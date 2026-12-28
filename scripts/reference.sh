#!/usr/bin/env bash
# Compare syntax acceptance for the shared, synthetic subset only.
set -euo pipefail
npm run build
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
root="$PWD"
cd "$work"
dotnet new globaljson --sdk-version 8.0.100 --roll-forward latestFeature
dotnet new console --framework net8.0 -o "$work"
dotnet add "$work" package Microsoft.SqlServer.TransactSql.ScriptDom --version 161.8901.0
cp "$root"/tests/contract/ScriptDom.cs "$work/Program.cs"
cd "$root"
node tests/contract/reference.js > "$work/cases.json"
cd "$work"
dotnet run --project "$work" -- "$work/cases.json"
