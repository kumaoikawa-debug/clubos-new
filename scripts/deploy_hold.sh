#!/usr/bin/env bash
# ClubOS NEW · 发版 hold：发版前把「大件」移出部署目录，发版后移回。
#
# 为什么：部署会把整个目录打包上传。venv(522M) / versions(82M) / static/uploads 等
# 加上测试库与 QA 截图，既拖慢上传又不该进线上；而真库 clubos.db 更不能被本地
# 副本覆盖线上数据。所以发版前先移到一个 hold 目录，发版后原样移回。
#
# 用法：bash scripts/deploy_hold.sh move <hold_dir>   # 移出（发版前）
#       bash scripts/deploy_hold.sh back <hold_dir>   # 移回（发版后）
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ACTION="${1:?用法: deploy_hold.sh move|back <hold_dir>}"
HOLD="${2:?用法: deploy_hold.sh move|back <hold_dir>}"
HOLD="$(cd "$(dirname "$HOLD")" && pwd)/$(basename "$HOLD")"
PARENT="$(dirname "$HOLD")"

# 要移出的条目：目录 + 通配。目录在前（体积大），通配在后。
DIRS=(venv versions ai-detail-reference __pycache__ static/uploads static/versions static/demo static/outputs)
GLOBS=('*.db' '*.png' 'ClubOS_*.html' 'UIUX_*.html' 'PlatformFullQA_*' 'PlatformQA_*' 'ClubOS_NEW_UIUX_*')

if [ "$ACTION" = "move" ]; then
  mkdir -p "$HOLD/moved" "$HOLD/changed"
  MANIFEST="$HOLD/manifest.json"
  : > "$HOLD/.moved_lines"
  for d in "${DIRS[@]}"; do
    [ -e "$ROOT/$d" ] || continue
    mkdir -p "$HOLD/moved/$(dirname "$d")"
    mv "$ROOT/$d" "$HOLD/moved/$d"
    f=$(find "$HOLD/moved/$d" -type f | wc -l | tr -d ' ')
    b=$(du -sk "$HOLD/moved/$d" | cut -f1)
    printf '{"rel":"%s","files":%s,"bytes":%s}' "$d" "$f" "$((b * 1024))" >> "$HOLD/.moved_lines"
    echo "  移出 $d"
  done
  for g in "${GLOBS[@]}"; do
    for f in $ROOT/$g; do
      [ -e "$f" ] || continue
      base=$(basename "$f")
      mv "$f" "$HOLD/moved/$base"
      sz=$(stat -f %z "$f" 2>/dev/null || echo 0)
      printf '{"rel":"%s","files":1,"bytes":%s}' "$base" "$sz" >> "$HOLD/.moved_lines"
      echo "  移出 $base"
    done
  done
  # 本次改动的文件留副本，供发版后做线上 SHA 比对
  for f in "$@"; do :; done
  python3 - "$ROOT" "$HOLD" <<'PY'
import hashlib, json, os, sys, subprocess, datetime
root, hold = sys.argv[1], sys.argv[2]
changed = []
try:
    out = subprocess.run(['git','-C',root,'diff','--name-only','HEAD~3','HEAD'],
                         capture_output=True, text=True, timeout=60).stdout.split()
except Exception:
    out = []
for rel in out:
    p = os.path.join(root, rel)
    if not os.path.isfile(p):
        continue
    dest = os.path.join(hold, 'changed', rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(p,'rb') as s, open(dest,'wb') as d:
        d.write(s.read())
    changed.append({'rel': rel,
                    'sha256': hashlib.sha256(open(p,'rb').read()).hexdigest(),
                    'disposition': 'copied_back_to_project'})
moved = []
ml = os.path.join(hold, '.moved_lines')
if os.path.exists(ml):
    raw = open(ml).read()
    dec = json.JSONDecoder()
    i = 0
    while i < len(raw):
        while i < len(raw) and raw[i] in ' \n\r\t':
            i += 1
        if i >= len(raw):
            break
        obj, j = dec.raw_decode(raw, i)
        moved.append(obj)
        i = j
man = {'created_at': datetime.datetime.now().isoformat(), 'root': root,
       'changed': changed, 'moved': moved}
with open(os.path.join(hold,'manifest.json'),'w',encoding='utf-8') as f:
    json.dump(man, f, ensure_ascii=False, indent=1)
os.path.exists(ml) and os.remove(ml)
print('  改动副本:', len(changed), '个；移出:', len(moved), '项')
for c in changed:
    print('    changed', c['rel'], c['sha256'][:16])
PY
  echo "HOLD 就绪：$HOLD"
  du -sh "$ROOT" | sed 's/^/  部署目录现体积: /'

elif [ "$ACTION" = "back" ]; then
  # 移回：先还原到项目，再删掉 hold 里的副本（瘦身）
  if [ -d "$HOLD/moved" ]; then
    (cd "$HOLD/moved" && find . -mindepth 1 -maxdepth 1 -print0 | while IFS= read -r -d '' t; do
      base=$(basename "$t")
      if [ -d "$t" ] && [ "$base" = "static" ]; then
        for sub in "$t"/*; do
          [ -e "$sub" ] || continue
          mkdir -p "$ROOT/static"
          mv "$sub" "$ROOT/static/$(basename "$sub")"
        done
      else
        mv "$t" "$ROOT/$base"
      fi
    done)
  fi
  rm -rf "$HOLD/moved"
  echo "已移回并瘦身：$HOLD"
else
  echo "未知动作：$ACTION" >&2; exit 2
fi
