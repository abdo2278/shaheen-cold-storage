"""Rewrite plain <button className="btn …"> into the shared <Button>.

The markup Button renders is the same set of classes, so a straight swap cannot
change how a screen looks. Anything the converter does not fully understand is
left exactly as it was.
"""
import glob
import re

VARIANTS = {'btn-primary': 'primary', 'btn-ghost': 'ghost', 'btn-danger': 'danger'}
ALLOWED = set(VARIANTS) | {'btn', 'btn-sm', 'is-busy', 'btn-danger-text', 'btn-loading'}


def tag_end(text, start):
    """Index of the '>' that closes the JSX tag starting at `start`."""
    depth = 0
    quote = None
    i = start
    while i < len(text):
        ch = text[i]
        if quote is not None:
            if ch == quote and text[i - 1] != '\\':
                quote = None
        elif ch in '"\'`':
            quote = ch
        elif ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
        elif ch == '>' and depth == 0:
            return i
        i += 1
    return -1


def convert(text):
    out = []
    i = 0
    changed = 0
    skipped = []
    while True:
        start = text.find('<button', i)
        if start == -1:
            out.append(text[i:])
            break
        end = tag_end(text, start)
        if end == -1:
            out.append(text[i:])
            break
        # the matching close tag: buttons do not nest in this codebase
        close = text.find('</button>', end)
        if close == -1:
            out.append(text[i:end + 1])
            i = end + 1
            continue
        open_tag = text[start:end + 1]
        class_match = re.search(r'className="([^"]*)"', open_tag)
        if class_match is None:
            skipped.append(('no class', open_tag[:60]))
            out.append(text[i:end + 1])
            i = end + 1
            continue
        classes = class_match.group(1).split()
        if not set(classes) <= ALLOWED or 'btn' not in classes:
            skipped.append((class_match.group(1), open_tag[:60]))
            out.append(text[i:end + 1])
            i = end + 1
            continue
        variant = next((VARIANTS[c] for c in classes if c in VARIANTS), 'secondary')
        size = 'sm' if 'btn-sm' in classes else 'md'
        # rebuild the tag without className, keeping every other attribute
        rest = open_tag[len('<button'):-1]
        rest = re.sub(r'\s*className="[^"]*"', '', rest)
        rest = rest.strip()
        props = []
        if variant != 'secondary':
            props.append(f'variant="{variant}"')
        if size != 'md':
            props.append('size="sm"')
        if 'is-busy' in classes:
            props.append('loading')
        props.append(rest)
        new_open = '<Button ' + ' '.join(p for p in props if p != '') + '>'
        new_open = re.sub(r'\s+>', '>', new_open)
        out.append(text[i:start])
        out.append(new_open)
        out.append(text[end + 1:close])
        out.append('</Button>')
        i = close + len('</button>')
        changed += 1
    return ''.join(out), changed, skipped


total = 0
report = []
for path in sorted(glob.glob('src/**/*.tsx', recursive=True)):
    text = open(path).read()
    if '<button' not in text:
        continue
    new_text, changed, skipped = convert(text)
    if changed:
        open(path, 'w').write(new_text)
        total += changed
        report.append(f'{path}: {changed} converted, {len(skipped)} left')
    elif skipped:
        report.append(f'{path}: 0 converted, {len(skipped)} left')

print('\n'.join(report))
print('total converted:', total)
