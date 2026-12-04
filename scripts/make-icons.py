#!/usr/bin/env python3
"""Generate PNG app icons in pure Python (zlib + struct, no external deps)."""

import math
import os
import struct
import zlib


def write_png(path, width, height, rows):
    def chunk(tag, data):
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    for row in rows:
        raw.append(0)
        raw.extend(row)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def lerp(a, b, t):
    return a + (b - a) * t


def lerp_rgb(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (
        int(lerp(c1[0], c2[0], t)),
        int(lerp(c1[1], c2[1], t)),
        int(lerp(c1[2], c2[2], t)),
    )


def render_icon(size, maskable=False):
    margin = int(size * (0.14 if maskable else 0.08))
    radius = int(size * (0.0 if maskable else 0.11))
    win_l, win_t = margin, margin
    win_r, win_b = size - margin, size - margin
    win_w = max(1, win_r - win_l)
    win_h = max(1, win_b - win_t)

    sky_stops = [
        (0.0, (11, 20, 51)),
        (0.45, (42, 42, 79)),
        (0.76, (176, 96, 122)),
        (1.0, (240, 138, 75)),
    ]

    pole_x = win_l + int(win_w * 0.28)
    pole_w = max(2, int(size * 0.024))
    arm_y = win_t + int(win_h * 0.22)
    arm_w = int(win_w * 0.16)

    sun_cx = win_l + int(win_w * 0.68)
    sun_cy = win_t + int(win_h * 0.36)
    sun_r = size * 0.068

    rows = []
    for y in range(size):
        row = bytearray(size * 4)
        ny = (y - win_t) / win_h
        # Sky color for this row
        sky_c = sky_stops[-1][1]
        if ny <= 0:
            sky_c = sky_stops[0][1]
        elif ny < 1:
            for i in range(len(sky_stops) - 1):
                t0, c0 = sky_stops[i]
                t1, c1 = sky_stops[i + 1]
                if t0 <= ny <= t1:
                    sky_c = lerp_rgb(c0, c1, (ny - t0) / (t1 - t0))
                    break

        for x in range(size):
            nx = (x - win_l) / win_w
            in_win = win_l <= x < win_r and win_t <= y < win_b

            # Rounded corners outside maskable
            if not maskable and in_win:
                cr = max(2, int(size * 0.09))
                dx = max(win_l + cr - x, 0, x - (win_r - 1 - cr))
                dy = max(win_t + cr - y, 0, y - (win_b - 1 - cr))
                if dx * dx + dy * dy > cr * cr:
                    in_win = False

            if not in_win:
                # Outer frame
                r, g, b, a = 8, 9, 13, 255
                if not maskable:
                    dx = max(radius - x, 0, x - (size - 1 - radius))
                    dy = max(radius - y, 0, y - (size - 1 - radius))
                    if dx * dx + dy * dy > radius * radius:
                        a = 0
            else:
                r, g, b = sky_c
                a = 255

                # Sun glow
                ds = math.hypot(x - sun_cx, y - sun_cy)
                if ds < sun_r * 1.8:
                    glow = max(0.0, 1.0 - ds / (sun_r * 1.8))
                    r, g, b = lerp_rgb((r, g, b), (246, 178, 107), 0.75 * (glow ** 1.4))

                # Distant hills + foreground ridge
                hill1 = 0.65 - 0.06 * math.sin(nx * 5.2 + 0.4) - 0.03 * math.cos(nx * 11.0)
                hill2 = 0.76 - 0.04 * math.sin(nx * 4.1 + 1.8)
                if ny > hill2:
                    r, g, b = 9, 11, 16
                elif ny > hill1:
                    r, g, b = 23, 27, 36

                # Catenary wire sag
                wire1_y = 0.25 + 0.05 * math.sin(nx * math.pi)
                wire2_y = 0.31 + 0.025 * math.sin(nx * math.pi)
                if abs(ny - wire1_y) * win_h < max(1.0, size * 0.005):
                    r, g, b = 10, 12, 18
                if abs(ny - wire2_y) * win_h < max(1.0, size * 0.004):
                    r, g, b = 10, 12, 18

                # Pole & cantilever arm
                if abs(x - pole_x) <= pole_w // 2 and y >= win_t + int(win_h * 0.08):
                    r, g, b = 5, 6, 8
                if pole_x <= x <= pole_x + arm_w and abs(y - arm_y) <= max(1, pole_w // 2):
                    r, g, b = 5, 6, 8

            idx = x * 4
            row[idx] = r
            row[idx + 1] = g
            row[idx + 2] = b
            row[idx + 3] = a
        rows.append(row)
    return rows


def main():
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")
    os.makedirs(out_dir, exist_ok=True)
    write_png(os.path.join(out_dir, "icon-192.png"), 192, 192, render_icon(192, False))
    write_png(os.path.join(out_dir, "icon-512.png"), 512, 512, render_icon(512, False))
    write_png(os.path.join(out_dir, "icon-maskable-512.png"), 512, 512, render_icon(512, True))
    print("Generated icons in", out_dir)


if __name__ == "__main__":
    main()
