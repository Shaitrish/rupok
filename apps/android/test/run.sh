#!/usr/bin/env bash
# The app's logic that runs without a device: file saving and Cloud sign-in.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test test/shell.test.mjs
mkdir -p build/test
javac -d build/test src/app/rupok/board/CloudSignIn.java test/CloudSignInTest.java
java -cp build/test app.rupok.board.CloudSignInTest
