//! The smartboard's touch and pen reports, straight from Windows (raw HID
//! input), for the native ink layer (native_ink.rs).
//!
//! The browser gets the same reports through Windows' pointer messages, its
//! own process, the page and back over IPC; here they arrive on the ink
//! thread as the board sends them. Nothing is taken from the browser: raw
//! input is a second copy, so tools, gestures and palm rules see what they
//! always saw. What is read is kept only while a contact is down
//! (ink_track.rs), and nothing leaves the process.
//!
//! A device this cannot read (no contact list, an odd report) is left out,
//! and strokes on it follow the browser's samples.

use std::collections::HashMap;
use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::addr_of;

use windows::Win32::Devices::HumanInterfaceDevice::{
    HIDP_CAPS, HIDP_STATUS_SUCCESS, HIDP_VALUE_CAPS, HidP_GetCaps, HidP_GetUsageValue,
    HidP_GetUsages, HidP_GetValueCaps, HidP_Input, PHIDP_PREPARSED_DATA,
};
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, RECT};
use windows::Win32::UI::Input::Pointer::GetPointerDeviceRects;
use windows::Win32::UI::Input::{
    GetRawInputData, GetRawInputDeviceInfoW, HRAWINPUT, RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER,
    RID_INPUT, RIDEV_INPUTSINK, RIDI_PREPARSEDDATA, RIM_TYPEHID, RegisterRawInputDevices,
};

use crate::ink_track::{Contacts, Sample, scale};

// HID usages (USB-IF HID Usage Tables: Generic Desktop, Digitizers).
const DESKTOP: u16 = 0x01;
const X: u16 = 0x30;
const Y: u16 = 0x31;
const DIGITISER: u16 = 0x0D;
const PEN: u16 = 0x02;
const TOUCH_SCREEN: u16 = 0x04;
const PRESSURE: u16 = 0x30;
const TIP: u16 = 0x42;
const CONTACT_ID: u16 = 0x51;
const CONTACT_COUNT: u16 = 0x54;

/// The largest report set or descriptor taken from a driver.
const MAX_BYTES: u32 = 1 << 20;
/// The screen a digitiser covers is asked for again after this long (a
/// changed resolution, another monitor).
const MAP_MS: f64 = 2000.0;

/// Send every touch screen's and pen's reports to `sink`, whatever window
/// they are for.
pub fn listen(sink: HWND) -> windows::core::Result<()> {
    let device = |usage| RAWINPUTDEVICE {
        usUsagePage: DIGITISER,
        usUsage: usage,
        dwFlags: RIDEV_INPUTSINK,
        hwndTarget: sink,
    };
    unsafe {
        RegisterRawInputDevices(
            &[device(TOUCH_SCREEN), device(PEN)],
            size_of::<RAWINPUTDEVICE>() as u32,
        )
    }
}

/// A value's range in the report: logical minimum and maximum, bits.
#[derive(Clone, Copy)]
struct Range {
    min: i64,
    max: i64,
    bits: u16,
}

impl Range {
    fn of(c: &HIDP_VALUE_CAPS) -> Range {
        let bits = c.BitSize.clamp(1, 32);
        let (min, mut max) = (i64::from(c.LogicalMin), i64::from(c.LogicalMax));
        if max <= min {
            // Descriptors write 65535 in 16 bits, which reads as -1.
            max = (1i64 << bits) - 1;
        }
        Range { min, max, bits }
    }

    fn value(self, raw: u32) -> i64 {
        let v = i64::from(raw);
        if self.min < 0 && (v >> (self.bits - 1)) & 1 == 1 {
            v - (1i64 << self.bits)
        } else {
            v
        }
    }
}

/// One contact's place in a report.
struct Slot {
    link: u16,
    x: Range,
    y: Range,
    pressure: Option<Range>,
}

struct Device {
    /// The parsed descriptor, as Windows hands it out (aligned).
    parsed: Vec<u64>,
    slots: Vec<Slot>,
    /// Contacts of the current frame still to come in further reports.
    remaining: usize,
    screen: Option<RECT>,
    mapped_at: f64,
}

impl Device {
    fn open(handle: HANDLE) -> Option<Device> {
        let mut size = 0u32;
        unsafe {
            GetRawInputDeviceInfoW(Some(handle), RIDI_PREPARSEDDATA, None, &mut size);
            if size == 0 || size > MAX_BYTES {
                return None;
            }
            let mut parsed = vec![0u64; (size as usize).div_ceil(8)];
            let got = GetRawInputDeviceInfoW(
                Some(handle),
                RIDI_PREPARSEDDATA,
                Some(parsed.as_mut_ptr().cast()),
                &mut size,
            );
            if got == 0 || got == u32::MAX {
                return None;
            }
            let data = PHIDP_PREPARSED_DATA(parsed.as_ptr() as isize);
            let mut caps = HIDP_CAPS::default();
            if HidP_GetCaps(data, &mut caps) != HIDP_STATUS_SUCCESS {
                return None;
            }
            let mut n = caps.NumberInputValueCaps;
            let mut values = vec![HIDP_VALUE_CAPS::default(); usize::from(n)];
            if n == 0
                || HidP_GetValueCaps(HidP_Input, values.as_mut_ptr(), &mut n, data)
                    != HIDP_STATUS_SUCCESS
            {
                return None;
            }
            values.truncate(usize::from(n));
            let find = |link: Option<u16>, page: u16, usage: u16| {
                values.iter().filter(move |c| {
                    let first = if c.IsRange {
                        c.Anonymous.Range.UsageMin
                    } else {
                        c.Anonymous.NotRange.Usage
                    };
                    c.UsagePage == page
                        && first == usage
                        && link.is_none_or(|l| l == c.LinkCollection)
                })
            };
            let mut slots: Vec<Slot> = Vec::new();
            for x in find(None, DESKTOP, X) {
                let link = x.LinkCollection;
                if slots.iter().any(|s| s.link == link) {
                    continue;
                }
                let Some(y) = find(Some(link), DESKTOP, Y).next() else {
                    continue;
                };
                slots.push(Slot {
                    link,
                    x: Range::of(x),
                    y: Range::of(y),
                    pressure: find(Some(link), DIGITISER, PRESSURE).next().map(Range::of),
                });
            }
            // Contacts fill a report's slots in the descriptor's order.
            slots.sort_by_key(|s| s.link);
            (!slots.is_empty()).then_some(Device {
                parsed,
                slots,
                remaining: 0,
                screen: None,
                mapped_at: f64::NEG_INFINITY,
            })
        }
    }

    fn value(&self, link: u16, page: u16, usage: u16, report: &[u8]) -> Option<u32> {
        let data = PHIDP_PREPARSED_DATA(self.parsed.as_ptr() as isize);
        let mut v = 0u32;
        let got = unsafe {
            HidP_GetUsageValue(HidP_Input, page, Some(link), usage, &mut v, data, report)
        };
        (got == HIDP_STATUS_SUCCESS).then_some(v)
    }

    fn touching(&self, link: u16, report: &mut [u8]) -> bool {
        let data = PHIDP_PREPARSED_DATA(self.parsed.as_ptr() as isize);
        let mut on = [0u16; 32];
        let mut n = on.len() as u32;
        let got = unsafe {
            HidP_GetUsages(
                HidP_Input,
                DIGITISER,
                Some(link),
                on.as_mut_ptr(),
                &mut n,
                data,
                report,
            )
        };
        got == HIDP_STATUS_SUCCESS && on.iter().take(n as usize).any(|u| *u == TIP)
    }

    /// One report: up to as many contacts as it has slots. More contacts
    /// than that come in further reports, whose contact count is 0.
    fn report(&mut self, handle: HANDLE, report: &mut [u8], now: f64, contacts: &mut Contacts) {
        let device = handle.0 as isize;
        if now - self.mapped_at > MAP_MS {
            self.mapped_at = now;
            let (mut own, mut screen) = (RECT::default(), RECT::default());
            self.screen = unsafe { GetPointerDeviceRects(handle, &mut own, &mut screen) }
                .is_ok()
                .then_some(screen)
                .filter(|r| r.right > r.left && r.bottom > r.top);
        }
        let Some(screen) = self.screen else { return };
        let here = match self.value(0, DIGITISER, CONTACT_COUNT, report) {
            // A pen, or a single-touch panel.
            None => self.slots.len(),
            Some(0) if self.remaining == 0 => {
                contacts.lift_all(device);
                return;
            }
            Some(n) => {
                if n > 0 {
                    self.remaining = n as usize;
                }
                let here = self.remaining.min(self.slots.len());
                self.remaining -= here;
                here
            }
        };
        for slot in &self.slots[..here] {
            let (Some(x), Some(y)) = (
                self.value(slot.link, DESKTOP, X, report),
                self.value(slot.link, DESKTOP, Y, report),
            ) else {
                continue;
            };
            let id = self
                .value(slot.link, DIGITISER, CONTACT_ID, report)
                .unwrap_or(0);
            let p = slot
                .pressure
                .and_then(|r| {
                    let v = r.value(self.value(slot.link, DIGITISER, PRESSURE, report)?);
                    Some((v - r.min) as f32 / (r.max - r.min) as f32)
                })
                // What the browser says of a pen without pressure.
                .unwrap_or(0.5);
            let sample = Sample {
                x: scale(
                    slot.x.value(x),
                    slot.x.min,
                    slot.x.max,
                    screen.left,
                    screen.right,
                ),
                y: scale(
                    slot.y.value(y),
                    slot.y.min,
                    slot.y.max,
                    screen.top,
                    screen.bottom,
                ),
                p,
                t: now,
            };
            contacts.report(device, id, self.touching(slot.link, report), sample);
        }
    }
}

/// Every digitiser heard from so far; `None` for one that cannot be read.
#[derive(Default)]
pub struct Digitisers {
    devices: HashMap<isize, Option<Device>>,
    /// The message's data (aligned), and one report of it.
    data: Vec<u64>,
    report: Vec<u8>,
}

impl Digitisers {
    /// Take a `WM_INPUT` message's reports into `contacts`.
    pub fn read(&mut self, lparam: LPARAM, now: f64, contacts: &mut Contacts) {
        let input = HRAWINPUT(lparam.0 as *mut c_void);
        let header_size = size_of::<RAWINPUTHEADER>() as u32;
        let mut size = 0u32;
        unsafe {
            GetRawInputData(input, RID_INPUT, None, &mut size, header_size);
            if size < header_size || size > MAX_BYTES {
                return;
            }
            // At least a whole RAWINPUT, so its fields can be read in place.
            let bytes = (size as usize).max(size_of::<RAWINPUT>());
            self.data.clear();
            self.data.resize(bytes.div_ceil(8), 0);
            let base = self.data.as_mut_ptr();
            let got = GetRawInputData(input, RID_INPUT, Some(base.cast()), &mut size, header_size);
            if got == u32::MAX || got < header_size {
                return;
            }
            let raw = base.cast::<RAWINPUT>().cast_const();
            let header = addr_of!((*raw).header).read();
            if header.dwType != RIM_TYPEHID.0 {
                return;
            }
            let hid = addr_of!((*raw).data.hid);
            let (each, count) = (
                addr_of!((*hid).dwSizeHid).read() as usize,
                addr_of!((*hid).dwCount).read() as usize,
            );
            let first = addr_of!((*hid).bRawData).cast::<u8>();
            let start = first as usize - base as usize;
            let fits = each
                .checked_mul(count)
                .and_then(|n| n.checked_add(start))
                .is_some_and(|end| end <= got as usize);
            if each == 0 || !fits {
                return;
            }
            let handle = header.hDevice;
            let Some(device) = self
                .devices
                .entry(handle.0 as isize)
                .or_insert_with(|| Device::open(handle))
            else {
                return;
            };
            for i in 0..count {
                self.report.clear();
                self.report
                    .extend_from_slice(std::slice::from_raw_parts(first.add(i * each), each));
                device.report(handle, &mut self.report, now, contacts);
            }
        }
    }
}
