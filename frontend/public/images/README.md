# Landing page photos

Photos are WebP files, which are about a third smaller than JPEG. Keep new photos under 250 KB.

| File | Used for |
|---|---|
| `hero.webp`, `hero-800.webp` | Top of the page (1200 px wide and a smaller 800 px copy for phones) |
| `field-crops.webp` | "Three things go wrong" section |
| `field-oxen.webp`, `field-sorghum.webp`, `field-trial.webp` | "In the field" row |
| `juba.webp`, `bor.webp` | Optional. Without them the page shows illustrations |

Convert a JPEG with: `python3 -c "from PIL import Image; Image.open('in.jpg').convert('RGB').save('out.webp','WEBP',quality=74)"`

Record the source and licence of every photo in `docs/photo-credits.md`. Only caption a photo with a place name if you have confirmed where it was taken.
