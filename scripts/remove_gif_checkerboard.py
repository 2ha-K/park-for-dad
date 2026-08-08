from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image, ImageSequence


ROOT = Path(__file__).resolve().parents[1]
GIF_DIR = ROOT / "public" / "gifs"


def edge_colors(image: Image.Image) -> set[tuple[int, int, int, int]]:
    pixels = image.load()
    width, height = image.size
    colors = {pixels[x, 0] for x in range(width)}
    colors.update(pixels[x, height - 1] for x in range(width))
    colors.update(pixels[0, y] for y in range(height))
    colors.update(pixels[width - 1, y] for y in range(height))
    return colors


def remove_connected_background(frame: Image.Image) -> Image.Image:
    image = frame.convert("RGBA")
    pixels = image.load()
    width, height = image.size
    background_colors = edge_colors(image)
    queue: deque[tuple[int, int]] = deque()
    visited = bytearray(width * height)

    for x in range(width):
        queue.append((x, 0))
        queue.append((x, height - 1))
    for y in range(height):
        queue.append((0, y))
        queue.append((width - 1, y))

    while queue:
        x, y = queue.popleft()
        offset = y * width + x
        if visited[offset]:
            continue
        visited[offset] = 1
        if pixels[x, y] not in background_colors:
            continue

        red, green, blue, _ = pixels[x, y]
        pixels[x, y] = (red, green, blue, 0)
        if x > 0:
            queue.append((x - 1, y))
        if x + 1 < width:
            queue.append((x + 1, y))
        if y > 0:
            queue.append((x, y - 1))
        if y + 1 < height:
            queue.append((x, y + 1))

    return image


def to_transparent_palette(frame: Image.Image) -> Image.Image:
    alpha = frame.getchannel("A")
    palette_frame = frame.convert("RGB").quantize(colors=255, method=Image.Quantize.FASTOCTREE)
    transparent_mask = alpha.point(lambda value: 255 if value < 128 else 0)
    palette_frame.paste(255, mask=transparent_mask)
    palette_frame.info["transparency"] = 255
    return palette_frame


def process_gif(source: Path, destination: Path) -> None:
    with Image.open(source) as gif:
        durations: list[int] = []
        frames: list[Image.Image] = []
        for frame in ImageSequence.Iterator(gif):
            durations.append(frame.info.get("duration", gif.info.get("duration", 80)))
            frames.append(to_transparent_palette(remove_connected_background(frame)))

        frames[0].save(
            destination,
            save_all=True,
            append_images=frames[1:],
            duration=durations,
            loop=gif.info.get("loop", 0),
            transparency=255,
            disposal=2,
            optimize=False,
        )


if __name__ == "__main__":
    for filename in ("popping.gif", "searching.gif"):
        source_path = GIF_DIR / filename
        destination_path = GIF_DIR / filename.replace(".gif", "-transparent.gif")
        process_gif(source_path, destination_path)
        print(destination_path)

    letter_source = ROOT / "public" / "icons" / "letter.png"
    letter_destination = ROOT / "public" / "icons" / "letter-transparent.png"
    with Image.open(letter_source) as letter:
        clean_letter = remove_connected_background(letter)
        bounds = clean_letter.getchannel("A").getbbox()
        if bounds:
            left, top, right, bottom = bounds
            padding = 28
            bounds = (
                max(0, left - padding),
                max(0, top - padding),
                min(clean_letter.width, right + padding),
                min(clean_letter.height, bottom + padding),
            )
            clean_letter = clean_letter.crop(bounds)
        clean_letter.save(letter_destination)
    print(letter_destination)
