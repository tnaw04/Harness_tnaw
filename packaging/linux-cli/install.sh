#!/bin/sh
set -eu
umask 077

fail() {
  printf '%s\n' "$@" >&2
  exit 1
}

installer=$(realpath -e -- "$0")
source_dir=${installer%/*}
[ -x "$source_dir/harness" ] && [ -x "$source_dir/harness-runtime" ] ||
  fail 'Hãy chạy trình cài đặt từ gói Harness đã giải nén. Run the installer from the extracted Harness archive.'

case "${XDG_DATA_HOME:-}" in
  /*) data_home=$XDG_DATA_HOME ;;
  *) data_home=$HOME/.local/share ;;
esac
profile=$data_home/harness-tnaw
runtime_dir=$(realpath -m -- "$profile/cli")
bin_dir=$HOME/.local/bin
command_path=$bin_dir/harness

collision() {
  fail "Đã có lệnh harness khác tại $command_path. Another harness command already exists at $command_path."
}

has_marker() {
  [ -f "$1" ] && [ "$(head -c 256 -- "$1" | head -n 2)" = "#!/bin/sh
# $2" ]
}

desktop_link() {
  desktop_shim=$1/bin/harness
  [ ! -L "$desktop_shim" ] && [ -f "$desktop_shim" ] &&
    [ "$(realpath -e -- "$desktop_shim")" = "$target" ] &&
    has_marker "$desktop_shim" "Written by Harness_tnaw: runs the desktop app's bundled harness CLI."
}

standalone_link() {
  case "${target%/*}" in
    "$runtime_dir"/release.????????)
      [ "${target##*/}" = harness ] &&
        has_marker "$target" "Written by Harness_tnaw: runs the standalone Harness CLI."
      ;;
    *) return 1 ;;
  esac
}

previous=
if [ -L "$command_path" ]; then
  previous=$(readlink -- "$command_path") || collision
  target=$(realpath -e -- "$command_path") || collision
  standalone_link || desktop_link "$profile" ||
    { [ -n "${T3CODE_HOME:-}" ] && desktop_link "$T3CODE_HOME"; } || collision
elif [ -e "$command_path" ]; then
  collision
fi

mkdir -p -- "$runtime_dir" "$bin_dir"
staging=$(mktemp -d -- "$bin_dir/.harness-install.XXXXXXXX")
incomplete=
trap 'rm -rf -- "$staging"; if [ -n "$incomplete" ]; then rm -rf -- "$incomplete"; fi' EXIT
trap 'exit 1' HUP INT TERM

# A detached server can still use its own executable and assets after the launcher is updated.
incomplete=$(mktemp -d -- "$runtime_dir/release.XXXXXXXX")
cp -a -- "$source_dir/." "$incomplete"
target=$incomplete/harness
incomplete=

if [ -z "$previous" ]; then
  ln -sT -- "$target" "$command_path" || collision
else
  ln -sT -- "$target" "$staging/harness"
  [ "$(readlink -- "$command_path")" = "$previous" ] || collision
  mv -Tf -- "$staging/harness" "$command_path"
fi

printf 'Đã cài Harness / Installed Harness at %s\n' "$command_path"
