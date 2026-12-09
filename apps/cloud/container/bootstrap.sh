#!/bin/bash
# Builds a hatchling's computer on a plain Debian image, from inside it: common tools, a desktop, Chromium and
# the agent. It runs once as root on the first start. The result is snapshotted, so later starts take seconds.
# Safe to run again: every step leaves things as they should be.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# A mirror caught mid-sync, or one bad download, fails a package with "Hash Sum mismatch". apt retries each file and
# asks caches for fresh copies; if a whole pass still fails, the lists and downloads are thrown away and it starts over.
# A pass installs everything or nothing it could not fetch: no --fix-missing, which installs the part that arrived and
# leaves the rest broken. A pass cut short, or a machine the hatchling changed, may still hold half-installed
# packages, so each pass first finishes or repairs what is there, or apt refuses everything with "Unmet dependencies".
cat > /etc/apt/apt.conf.d/80-egg <<'EOF'
Acquire::Retries "5";
Acquire::http::No-Cache "true";
Acquire::By-Hash "force";
EOF
packages=(
  bash ca-certificates coreutils curl wget git jq less procps psmisc ripgrep sudo tini unzip zip xz-utils zstd
  python3 python3-pip python3-venv build-essential
  chromium fonts-liberation fonts-noto-core fonts-noto-color-emoji libnss3-tools
  xvfb openbox x11vnc x11-utils xdotool dbus-x11
  hsetroot tint2 xterm pcmanfm adwaita-icon-theme fonts-dejavu-core
  at-spi2-core libxi6 libxtst6 libglib2.0-bin gsettings-desktop-schemas
)
for try in 1 2 3; do
  dpkg --configure -a || true
  if apt-get update && apt-get install -y --no-install-recommends --fix-broken && apt-get install -y --no-install-recommends "${packages[@]}"; then break; fi
  [ "$try" = 3 ] && exit 100
  echo "apt pass $try failed, starting over"
  apt-get clean
  rm -rf /var/lib/apt/lists/*
  sleep $((try * 20))
done
apt-get clean
rm -rf /var/lib/apt/lists/*

# Anthropic's agent and the browser tools an agent drives Chromium with. These are the versions a new machine
# starts on; egg-agents keeps both agents current after that.
# npm runs a package's install script only when the package is allowed by name. The agent needs its own.
npm install --global --allow-scripts=@anthropic-ai/claude-code @anthropic-ai/claude-code@2.1.337 @playwright/mcp@0.0.86
# Playwright itself, for playing back what the owner taught (egg-replay). It drives the Chromium already here.
npm install --global playwright-core@1.65.1
# OpenAI's agent, for hatchlings that think with an OpenAI key.
npm install --global --allow-scripts=@openai/codex @openai/codex@0.175.0
npm cache clean --force

# Computer use (plan/59-computer-use.md): cua-driver drives the desktop's apps through X and the accessibility bus.
# Pinned and checked here; the machine works without it, so a failed fetch only leaves it out.
cua_version=0.73.7
case "$(uname -m)" in
  x86_64) cua_build=linux-x86_64-binary cua_sum=dd1fe766084961b7b13117b87321d7fc501ace870eb2d50330ef94921ba1081e ;;
  aarch64|arm64) cua_build=linux-arm64-binary cua_sum=78fb9aa5808d9957a5d2fa1f6d65bd490ca1a724806760a71d38c51afd26d680 ;;
  *) cua_build="" ;;
esac
install_cua() {
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL --retry 5 -o "$tmp/cua.tar.gz" "https://github.com/trycua/cua/releases/download/cua-driver-rs-v$cua_version/cua-driver-rs-$cua_version-$cua_build.tar.gz" &&
    echo "$cua_sum  $tmp/cua.tar.gz" | sha256sum -c - &&
    rm -rf /opt/cua-driver && mkdir -p /opt/cua-driver && tar -xzf "$tmp/cua.tar.gz" -C /opt/cua-driver &&
    chmod 755 /opt/cua-driver/cua-driver && ln -sf /opt/cua-driver/cua-driver /usr/local/bin/cua-driver
  local ok=$?
  rm -rf "$tmp"
  return $ok
}
if [ -n "$cua_build" ] && [ "$(cat /opt/cua-driver/.version 2>/dev/null)" != "$cua_version" ]; then
  if install_cua; then echo "$cua_version" > /opt/cua-driver/.version; else echo "no computer use: cua-driver $cua_version did not install"; fi
fi

# The hatchling works as "egg", user and group 1000. The image may already have a user or a group with that
# number under another name, or neither, so each is renamed if it is there and made if it is not.
if ! getent group egg >/dev/null; then
  if getent group 1000 >/dev/null; then groupmod --new-name egg "$(getent group 1000 | cut -d: -f1)"; else groupadd --gid 1000 egg; fi
fi
if ! id egg >/dev/null 2>&1; then
  if getent passwd 1000 >/dev/null; then
    # The home folder is not moved by usermod: on this image that move fails. It is copied below instead.
    old="$(getent passwd 1000 | cut -d: -f1)"
    usermod --login egg "$old"
    mkdir -p /home/egg
    [ -d "/home/$old" ] && cp -a "/home/$old/." /home/egg/ 2>/dev/null || true
  else
    useradd --uid 1000 --gid egg --create-home --home-dir /home/egg --shell /bin/bash egg
  fi
fi
usermod --gid egg --home /home/egg --shell /bin/bash egg
mkdir -p /home/egg
chown -R egg:egg /home/egg
# sudo is open: the machine is the hatchling's own.
echo "egg ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/egg
mkdir -p /workspace/library /workspace/.egg /tmp/.X11-unix
chmod 1777 /tmp/.X11-unix
chown -R egg:egg /workspace

chmod 755 /opt/egg/bin/*
for tool in egg-propose egg-approve egg-remember egg-supervise egg-app egg-pay egg-login; do ln -sf /opt/egg/bin/egg-tool.mjs "/usr/local/bin/$tool"; done
ln -sf /opt/egg/bin/egg-browser /usr/local/bin/egg-browser
