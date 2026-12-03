#!/usr/bin/env sh
cd "$(dirname "$0")"
if command -v node >/dev/null 2>&1; then
  exec node server.js "$@"
else
  echo "Node.js not found - opening index.html directly."
  if command -v xdg-open >/dev/null 2>&1; then xdg-open index.html; else open index.html; fi
fi
