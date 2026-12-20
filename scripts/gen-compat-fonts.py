# Генерирует remotion/compatFonts.ts: открытые шрифты (OFL, с кириллицей) под именами шрифтов Мака,
# которых нет в Windows. Запуск: python3 scripts/gen-compat-fonts.py
import json, os
MAP = [
    # (имена шрифтов Мака, пакет @fontsource, [(вес, стиль)])
    (["Helvetica Neue", "Helvetica"], "inter", [(w, "normal") for w in (300, 400, 500, 600, 700, 800, 900)] + [(400, "italic")]),
    (["Avenir Next", "Avenir"], "montserrat", [(w, "normal") for w in (400, 500, 600, 700, 800)]),
    (["Avenir Next Condensed"], "fira-sans-extra-condensed", [(500, "normal"), (600, "normal"), (700, "normal")]),
    (["PT Sans Narrow"], "pt-sans-narrow", [(400, "normal"), (700, "normal")]),
    (["DIN Condensed", "DIN Alternate"], "fira-sans-extra-condensed", [(400, "normal"), (700, "normal")]),
    (["Arial Narrow"], "roboto-condensed", [(400, "normal"), (700, "normal")]),
    (["Baskerville"], "lora", [(400, "normal"), (400, "italic"), (700, "normal")]),
    (["Menlo", "Monaco"], "jetbrains-mono", [(400, "normal"), (700, "normal")]),
    (["Marker Felt", "Chalkboard SE"], "neucha", [(400, "normal")]),
    (["Snell Roundhand", "Apple Chancery"], "marck-script", [(400, "normal")]),
]
SUBSETS = ["latin", "cyrillic"]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
imports, entries, n = [], [], 0
for families, pkg, styles in MAP:
    uni = json.load(open(f"{root}/node_modules/@fontsource/{pkg}/unicode.json"))
    for weight, style in styles:
        for sub in SUBSETS:
            f = f"{pkg}-{sub}-{weight}-{style}.woff2"
            assert os.path.exists(f"{root}/node_modules/@fontsource/{pkg}/files/{f}"), f
            var = f"f{n}"
            n += 1
            imports.append(f'import {var} from "@fontsource/{pkg}/files/{f}";')
            for fam in families:
                entries.append(f'  {{ family: {json.dumps(fam)}, url: {var}, weight: "{weight}", style: "{style}", unicodeRange: {json.dumps(uni[sub])} }},')
out = f"""// СГЕНЕРИРОВАНО scripts/gen-compat-fonts.py — не править руками.
// Шрифты Мака, которых нет в Windows: под их именами грузим похожие открытые шрифты (OFL, с кириллицей).
// На Маке не грузим ничего — там есть настоящие.
{chr(10).join(imports)}

export type CompatFont = {{ family: string; url: string; weight: string; style: string; unicodeRange: string }};
const IS_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent);
export const COMPAT_FONTS: CompatFont[] = IS_MAC
  ? []
  : [
{chr(10).join(entries)}
    ];
"""
open(f"{root}/remotion/compatFonts.ts", "w").write(out)
print(n, "files,", len(entries), "faces")
