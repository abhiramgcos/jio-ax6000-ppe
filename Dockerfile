FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential bash bc binutils bison bzip2 ca-certificates ccache cmake cpio curl \
    device-tree-compiler file flex gawk gettext git libelf-dev libncurses-dev libssl-dev \
    libzstd-dev patch perl python3 python3-setuptools python3-pyelftools python3-venv \
    qemu-system-arm qemu-user gcc-aarch64-linux-gnu libc6-dev-arm64-cross \
    rsync time unzip wget xz-utils zlib1g-dev zstd \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m builder && mkdir /build && chown builder:builder /build
USER builder
WORKDIR /build
ENV LC_ALL=C.UTF-8
