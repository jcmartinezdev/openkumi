#!/bin/sh
# Writes what one package manager needs for a release: the files in packaging/, with that
# release's version and checksums put in. The release workflow runs it once the release is out
# (the "4. Package managers" jobs in .github/workflows/release.yml); run it yourself to see what
# would be sent:
#
#   sh packaging/render.sh homebrew 0.0.19 SHA256SUMS out/   # out/Casks/openkumi.rb
#   sh packaging/render.sh aur      0.0.19 SHA256SUMS out/   # out/PKGBUILD and the files beside it
#   sh packaging/render.sh winget   0.0.19 SHA256SUMS out/   # out/manifests/o/OpenKumi/OpenKumi/0.0.19/
#
# SHA256SUMS is the release's own list of checksums, one of its files. Only the version and the
# checksums change; everything else is taken from packaging/ as it is. Run against the release a
# file was last written for, it gives that file back unchanged.
set -eu

[ $# -eq 4 ] || { echo "usage: sh packaging/render.sh homebrew|aur|winget <version> <SHA256SUMS> <folder>" >&2; exit 2; }
kind=$1 version=$2 sums=$3 out=$4
here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")

stop() { echo "render.sh: $1" >&2; exit 1; }
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || stop "\"$version\" is not a version like 0.0.19"
[ -f "$sums" ] || stop "there is no file $sums"

# sum <a file of the release>: its checksum, from SHA256SUMS.
sum() {
  s=$(awk -v f="$1" '$2 == f || $2 == "*" f { print $1 }' "$sums")
  echo "$s" | grep -Eq '^[0-9a-f]{64}$' || stop "$sums has no checksum for $1"
  echo "$s"
}
# sha <a file here>: its checksum.
sha() { { command -v sha256sum >/dev/null && sha256sum "$1" || shasum -a 256 "$1"; } | cut -d' ' -f1; }
# has <file> <line>: stops unless the file has that line, word for word.
has() { grep -Fqx -- "$2" "$1" || stop "$(basename "$1") came out without the line: $2 (was the line in packaging/ changed?)"; }

homebrew() {
  dmg=$(sum OpenKumi-mac-arm64.dmg)
  cask="$out/Casks/openkumi.rb"
  mkdir -p "$out/Casks"
  sed -e "s/^  version \".*\"\$/  version \"$version\"/" \
      -e "s/^  sha256 \".*\"\$/  sha256 \"$dmg\"/" \
      "$here/homebrew/openkumi.rb" > "$cask"
  has "$cask" "  version \"$version\""
  has "$cask" "  sha256 \"$dmg\""
}

aur() {
  x64=$(sum OpenKumi-linux-x86_64.AppImage)
  arm=$(sum OpenKumi-linux-arm64.AppImage)
  # The two sources that are not the AppImage, in the order of source=(): the menu entry kept
  # here, and OpenKumi's license as it is at the release's tag (which is the one checked out).
  desktop=$(sha "$here/aur/openkumi.desktop")
  license=$(sha "$root/LICENSE")
  mkdir -p "$out"
  awk -v v="$version" -v d="$desktop" -v l="$license" -v x="$x64" -v a="$arm" -v q="'" '
    /^pkgver=/              { print "pkgver=" v; next }
    /^pkgrel=/              { print "pkgrel=1"; next }
    /^sha256sums=\(/        { print "sha256sums=(" q d q; getline; print "            " q l q ")"; next }
    /^sha256sums_x86_64=/   { print "sha256sums_x86_64=(" q x q ")"; next }
    /^sha256sums_aarch64=/  { print "sha256sums_aarch64=(" q a q ")"; next }
    { print }
  ' "$here/aur/PKGBUILD" > "$out/PKGBUILD"
  has "$out/PKGBUILD" "pkgver=$version"
  has "$out/PKGBUILD" "sha256sums=('$desktop'"
  has "$out/PKGBUILD" "            '$license')"
  has "$out/PKGBUILD" "sha256sums_x86_64=('$x64')"
  has "$out/PKGBUILD" "sha256sums_aarch64=('$arm')"
  cp "$here/aur/openkumi.desktop" "$here/aur/LICENSE" "$here/aur/REUSE.toml" "$out/"
}

winget() {
  # Apart, so that a missing checksum stops here rather than vanish into the pipe.
  exe=$(sum OpenKumi-win-x64.exe)
  exe=$(printf '%s' "$exe" | tr 'a-f' 'A-F')
  # The identifier as the manifests say it, whatever their files are called.
  id=$(sed -n 's/^PackageIdentifier: //p' "$here"/winget/*.yaml | sort -u)
  [ -n "$id" ] && [ "$(echo "$id" | wc -l)" -eq 1 ] || stop "the manifests in packaging/winget do not agree on one PackageIdentifier"
  # manifests/<first letter, small>/<each part of the identifier>/<version>/, as in winget-pkgs.
  dir="$out/manifests/$(printf %.1s "$id" | tr 'A-Z' 'a-z')/$(echo "$id" | tr . /)/$version"
  notes="https://openkumi.ai/changelog/$(echo "$version" | tr . -)"
  mkdir -p "$dir"
  for file in "$here"/winget/*.yaml; do
    sed -e "s/^PackageVersion: .*/PackageVersion: $version/" \
        -e "s#/releases/download/v[0-9.]*/#/releases/download/v$version/#" \
        -e "s/^\(  InstallerSha256: \).*/\1$exe/" \
        -e "s#^ReleaseNotesUrl: .*#ReleaseNotesUrl: $notes#" \
        "$file" > "$dir/$(basename "$file")"
    has "$dir/$(basename "$file")" "PackageVersion: $version"
  done
  has "$dir/$id.installer.yaml" "  InstallerUrl: https://github.com/jcmartinezdev/openkumi/releases/download/v$version/OpenKumi-win-x64.exe"
  has "$dir/$id.installer.yaml" "  InstallerSha256: $exe"
  has "$dir/$id.locale.en-US.yaml" "ReleaseNotesUrl: $notes"
}

case $kind in
  homebrew | aur | winget) "$kind" ;;
  *) stop "\"$kind\" is not homebrew, aur or winget" ;;
esac
