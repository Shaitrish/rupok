//! Overlapping ink must look like one ink: where a stroke runs back over
//! itself, and where a stroke crosses an older one, every pixel has at least
//! as much ink as either piece alone. Seams of page colour there (dark on a
//! dark page, light on a white one) were the "shadow" edges teachers saw:
//! - a stroke's own retrace: the earlier segment's faint antialiased edge
//!   kept the later segment's solid ink out (`ink.wgsl`, top);
//! - a loaded page: `compact` laid strokes out by place, not z-order, so a
//!   nearer stroke drawn first kept the older one out of its soft edge.
//!
//! Wet and dry. Needs a GPU adapter; skipped without one. With
//! RUPOK_OVERLAP_DUMP=dir, writes each case over a white and a dark page as
//! PPM images to look at.

use rupok_core::StrokeData;
use rupok_ink::{Brush, StrokePoint};
use rupok_render::{Camera, Gpu, InkRenderer};

const W: u32 = 320;
const H: u32 = 200;
const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const INK: u32 = 0x1c2024ff;

struct Rig {
    gpu: Gpu,
    target: wgpu::Texture,
    view: wgpu::TextureView,
}

fn rig() -> Option<Rig> {
    let Ok(gpu) = Gpu::headless() else {
        eprintln!("no GPU adapter: skipped");
        return None;
    };
    let target = gpu.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("target"),
        size: wgpu::Extent3d {
            width: W,
            height: H,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    });
    let view = target.create_view(&Default::default());
    Some(Rig { gpu, target, view })
}

impl Rig {
    fn read(&self) -> Vec<[u8; 4]> {
        let row = (W * 4).div_ceil(256) * 256;
        let buf = self.gpu.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("readback"),
            size: u64::from(row * H),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut enc = self.gpu.device.create_command_encoder(&Default::default());
        enc.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &self.target,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &buf,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(row),
                    rows_per_image: Some(H),
                },
            },
            wgpu::Extent3d {
                width: W,
                height: H,
                depth_or_array_layers: 1,
            },
        );
        self.gpu.queue.submit(Some(enc.finish()));
        buf.slice(..).map_async(wgpu::MapMode::Read, |_| {});
        self.gpu
            .device
            .poll(wgpu::PollType::wait_indefinitely())
            .unwrap();
        let data = buf.slice(..).get_mapped_range().expect("mapped");
        (0..H)
            .flat_map(|y| (0..W).map(move |x| (y, x)))
            .map(|(y, x)| {
                let i = (y * row + x * 4) as usize;
                [data[i], data[i + 1], data[i + 2], data[i + 3]]
            })
            .collect()
    }

    /// Dry strokes, added in this order; `compact` as on loading a page.
    fn dry(
        &self,
        strokes: &[&[StrokePoint]],
        ink: Ink,
        compact: bool,
        cam: Camera,
    ) -> Vec<[u8; 4]> {
        let mut r = InkRenderer::new(&self.gpu.device, &self.gpu.queue, FORMAT);
        for (i, pts) in strokes.iter().enumerate() {
            r.add_stroke(&format!("s{i}"), &stroke(pts, ink));
        }
        if compact {
            r.compact();
        }
        r.render(
            &self.gpu.device,
            &self.gpu.queue,
            &self.view,
            W,
            H,
            cam,
            1.0,
        );
        self.read()
    }

    /// One wet stroke.
    fn wet(&self, pts: &[StrokePoint], (brush, opacity): Ink) -> Vec<[u8; 4]> {
        let mut r = InkRenderer::new(&self.gpu.device, &self.gpu.queue, FORMAT);
        r.set_wet(pts, WIDTH, brush, INK, opacity);
        r.render(
            &self.gpu.device,
            &self.gpu.queue,
            &self.view,
            W,
            H,
            Camera::default(),
            1.0,
        );
        self.read()
    }
}

const WIDTH: f32 = 6.0;

/// A pen style and its opacity.
type Ink = (Brush, f32);

/// Solid pens (the default pen first), pencil grain, and see-through ink (a
/// marker at its default opacity).
const INKS: [Ink; 4] = [
    (Brush::Pen, 1.0),
    (Brush::Ballpoint, 1.0),
    (Brush::Pencil, 1.0),
    (Brush::Pen, 0.8),
];

fn stroke(points: &[StrokePoint], (brush, opacity): Ink) -> StrokeData {
    StrokeData {
        tool: "pen".into(),
        color: INK,
        width: WIDTH,
        opacity,
        points: points.to_vec(),
        offset: [0.0, 0.0],
        shape: None,
        geom: None,
        brush: Some(brush.as_str().into()),
    }
}

/// Points every ~1 px from `a` to `b`, the first at time `t0` (ms / 4).
fn line(a: [f32; 2], b: [f32; 2], t0: u32) -> Vec<StrokePoint> {
    let n = ((b[0] - a[0]).hypot(b[1] - a[1]).ceil() as u32).max(1);
    (0..=n)
        .map(|i| {
            let t = i as f32 / n as f32;
            StrokePoint {
                x: a[0] + (b[0] - a[0]) * t,
                y: a[1] + (b[1] - a[1]) * t,
                p: 0.5,
                dt: (t0 + i) * 4,
            }
        })
        .collect()
}

fn dump(name: &str, img: &[[u8; 4]]) {
    let Ok(dir) = std::env::var("RUPOK_OVERLAP_DUMP") else {
        return;
    };
    for (page, bg) in [("white", [255.0f32; 3]), ("dark", [20.0, 24.0, 28.0])] {
        let mut f = format!("P6 {W} {H} 255\n").into_bytes();
        for p in img {
            let a = f32::from(p[3]) / 255.0;
            for c in 0..3 {
                // Premultiplied ink over the page, as the browser composites it.
                let v = f32::from(p[c]) + bg[c] * (1.0 - a);
                f.push(v.round().clamp(0.0, 255.0) as u8);
            }
        }
        std::fs::write(format!("{dir}/{name}-{page}.ppm"), f).expect("dump");
    }
}

/// Every pixel of `both` has at least the ink (alpha) of each piece alone,
/// within rounding. Returns how many pixels fall short.
fn seams(both: &[[u8; 4]], pieces: &[&[[u8; 4]]]) -> usize {
    both.iter()
        .enumerate()
        .filter(|(i, p)| pieces.iter().any(|q| p[3].saturating_add(6) < q[*i][3]))
        .count()
}

fn inked(img: &[[u8; 4]]) -> usize {
    img.iter().filter(|p| p[3] > 0).count()
}

#[test]
fn a_stroke_written_back_over_itself_has_no_seam() {
    let Some(rig) = rig() else { return };
    // Out along a line and back just below it, as in the down- and
    // up-strokes of n, m and h, a scribble, or a Bangla matra: the return
    // pass covers the outward pass's lower edge.
    let out = line([20.0, 100.0], [300.0, 100.0], 0);
    let back = line([300.0, 100.0], [20.0, 103.0], out.len() as u32);
    let mut both = out.clone();
    both.extend_from_slice(&back[1..]);
    for ink in INKS {
        let name = format!("{}-{}", ink.0.as_str(), ink.1);
        let a = rig.dry(&[&out], ink, false, Camera::default());
        let b = rig.dry(&[&back], ink, false, Camera::default());
        let dry = rig.dry(&[&both], ink, false, Camera::default());
        let wet = rig.wet(&both, ink);
        dump(&format!("retrace-{name}-dry"), &dry);
        dump(&format!("retrace-{name}-wet"), &wet);
        assert!(inked(&dry) > 1000, "{name}: stroke did not render");
        let (sd, sw) = (seams(&dry, &[&a, &b]), seams(&wet, &[&a, &b]));
        eprintln!("retrace {name:<14} seam pixels: dry {sd}, wet {sw}");
        assert_eq!(
            sd, 0,
            "{name}: {sd} seam pixels where the dry stroke runs over itself"
        );
        assert_eq!(
            sw, 0,
            "{name}: {sw} seam pixels where the wet stroke runs over itself"
        );
    }
}

#[test]
fn a_loaded_page_draws_crossing_strokes_back_to_front() {
    let Some(rig) = rig() else { return };
    // A long flat line, then a short stroke across it whose centre lies in
    // an earlier spatial cell (x < 512): `compact` used to draw it first.
    let flat = line([420.0, 100.0], [1000.0, 100.0], 0);
    let across = line([480.0, 40.0], [500.0, 160.0], 0);
    let cam = Camera {
        x: 400.0,
        y: 0.0,
        zoom: 1.0,
    };
    for ink in INKS {
        let name = format!("{}-{}", ink.0.as_str(), ink.1);
        let a = rig.dry(&[&flat], ink, false, cam);
        let b = rig.dry(&[&across], ink, false, cam);
        let written = rig.dry(&[&flat, &across], ink, false, cam);
        let loaded = rig.dry(&[&flat, &across], ink, true, cam);
        dump(&format!("loaded-{name}"), &loaded);
        assert!(inked(&loaded) > 1000, "{name}: strokes did not render");
        let s = seams(&loaded, &[&a, &b]);
        assert_eq!(
            s, 0,
            "{name}: {s} seam pixels where a loaded stroke crosses another"
        );
        // And the page looks as it did while it was written.
        let changed = written
            .iter()
            .zip(&loaded)
            .filter(|(p, q)| p[3].abs_diff(q[3]) > 2)
            .count();
        assert_eq!(
            changed, 0,
            "{name}: loading the page changed {changed} pixels"
        );
    }
}
