# The base image of every hatchling's computer: Linux, Node, the agent, common tools, a desktop and Chromium.
# Cloudflare runs linux/amd64. Keep the sandbox tag equal to the @cloudflare/sandbox version in package.json.
FROM node:26-trixie-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash ca-certificates coreutils curl wget git jq less procps psmisc ripgrep sudo tini unzip zip xz-utils \
      python3 python3-pip python3-venv build-essential \
      chromium fonts-liberation fonts-noto-core fonts-noto-color-emoji libnss3-tools \
      xvfb openbox x11vnc websockify x11-utils xdotool dbus-x11 \
    && rm -rf /var/lib/apt/lists/*

# The agent CLI and the browser tools it drives Chromium with.
RUN npm install --global @anthropic-ai/claude-code@2.1.331 @playwright/mcp@0.0.86 && npm cache clean --force

# The helper the Sandbox SDK runs for file operations and workspace backups.
COPY --from=docker.io/cloudflare/sandbox:1.0.3 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

# The hatchling works as "egg" (uid 1000, the node image's first user renamed). sudo is open: the machine is its own.
RUN usermod --login egg --home /home/egg --move-home node && groupmod --new-name egg node \
    && echo "egg ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/egg \
    && mkdir -p /workspace/library /workspace/.egg /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix \
    && chown -R egg:egg /workspace

COPY --chmod=755 bin/ /opt/egg/bin/
COPY mcp.json /opt/egg/mcp.json
RUN for tool in egg-propose egg-approve egg-remember egg-supervise; do ln -s /opt/egg/bin/egg-tool.mjs /usr/local/bin/$tool; done \
    && ln -s /opt/egg/bin/egg-browser /usr/local/bin/egg-browser

ENV PATH=/opt/egg/bin:$PATH
WORKDIR /workspace
# 6080: the screen with control. 6081: the screen to watch. Reached only through the worker.
EXPOSE 6080 6081
ENTRYPOINT ["/usr/bin/tini", "--", "/opt/egg/bin/egg-entry"]
