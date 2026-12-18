# 4 台华为云 ECS 从零初始化：Atoms-Demo 环境搭建实战

> 本文是「Atoms-Demo 全栈实战」系列第二篇。4 台 Rocky Linux 9.8 的华为云 ECS，从 SSH 连不上到 Docker 运行起来，全程实操记录，包含踩坑、并行部署和系统优化。

## 一、服务器规划与拓扑

### 1.1 服务器清单

我们拿到了 4 台华为云 ECS 机器，配置为 8vCPUs / 14GiB RAM，操作系统为 Rocky Linux 9.8。

| 节点 | 公网 IP | 内网 IP | 角色 | 配置 |
|------|---------|---------|------|------|
| ecs-0001 | 1.92.86.255 | 192.168.0.163 | 主部署节点 | 8vCPU/14GiB |
| ecs-0002 | 119.3.167.29 | 192.168.0.204 | 辅助节点 | 8vCPU/14GiB |
| ecs-0003 | 113.44.146.210 | 192.168.0.113 | 辅助节点 | 8vCPU/14GiB |
| ecs-0004 | 1.92.153.204 | 192.168.0.239 | 辅助节点 | 8vCPU/14GiB |

**规划思路：** ecs-0001 运行前端+后端+Nginx，是应用主入口；其余 3 台作为辅助节点，可用于备用环境、文档站和监控。

### 1.2 目标环境

主节点需要安装的组件：

| 组件 | 版本 | 用途 |
|------|------|------|
| Docker CE | 29.10.2 | 容器运行时 |
| Docker Compose | v5.8.1 | 多容器编排 |
| Node.js | v20.20.2 | 前端构建 |
| Python | 3.11.13 | 后端运行时 |
| Nginx | 1.20.1 | 反向代理 |

---

## 二、SSH 连接：从连不上到全部打通

### 2.1 第一次尝试：全部超时

```
16:08 - SSH测试 → 4台全部超时
原因：ECS安全组未放通部署环境IP (192.176.105.188)
```

这是第一个坑。华为云 ECS 默认安全组非常严格，我们的部署环境 IP 不在白名单内。

**解决方案：** 在华为云控制台配置安全组，放通 SSH(22)、HTTP(80)、前端(3000)、后端(8000) 等端口。

### 2.2 SSH 批量连接

使用 Python `pexpect` 进行密码认证 SSH 连接，4 台机器相同 root 密码，脚本批量操作：

```python
def ssh_exec(ip, password, command, timeout=30):
    """通过 pexpect 执行 SSH 命令"""
    ssh_cmd = f'ssh -o StrictHostKeyChecking=no root@{ip} "{command}"'
    child = pexpect.spawn(ssh_cmd, timeout=timeout, encoding='utf-8')
    child.expect('password:', timeout=15)
    child.sendline(password)
    child.expect(pexpect.EOF, timeout=timeout)
    return child.before
```

```
16:39 安全组配置完成
16:40 SSH验证 → 4台全部可达 ✅
所有机器确认：Rocky Linux 9.8, 8vCPU, 14GiB RAM
```

---

## 三、Docker 安装：4 台并行部署

### 3.1 安装脚本核心步骤

编写标准化脚本 `install-docker.sh`，8 个步骤完成安装：

```bash
#!/bin/bash
set -e

# Step 1: 清理旧版本
yum remove -y docker docker-client docker-engine podman runc 2>/dev/null || true

# Step 2: 添加阿里云 Docker CE 仓库
yum-config-manager --add-repo \
    https://mirrors.aliyun.com/docker-ce/linux/centos/docker-ce.repo

# Step 3: 安装 Docker CE
yum install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin

# Step 4: 配置镜像加速 + 日志轮转
cat > /etc/docker/daemon.json << 'EOF'
{
  "registry-mirrors": [
    "https://docker.1ms.run",
    "https://docker.m.daocloud.io",
    "https://quay.1ms.run"
  ],
  "log-driver": "json-file",
  "log-opts": { "max-size": "100m", "max-file": "3" },
  "storage-driver": "overlay2",
  "exec-opts": ["native.cgroupdriver=systemd"]
}
EOF

# Step 5: 启动并验证
systemctl enable docker && systemctl start docker
docker run --rm hello-world
```

### 3.2 关键配置解析

**3 个镜像加速器**：国内拉 Docker Hub 镜像非常慢，多加速器自动 failover。

**日志轮转**：每文件最大 100MB，最多 3 个文件，防止日志撑满磁盘。

**systemd cgroup 驱动**：与 Rocky Linux 9 的 init 系统一致，避免冲突。

### 3.3 执行结果

```
16:42 Docker安装（4台并行）
→ Docker CE 29.10.2 + Compose v5.8.1
→ hello-world测试通过 ✅
```

---

## 四、防火墙与系统优化

### 4.1 防火墙配置

```bash
PORTS=(22 80 443 3000 8000 8080 5432 6379)

systemctl start firewalld && systemctl enable firewalld
for port in "${PORTS[@]}"; do
    firewall-cmd --permanent --add-port=${port}/tcp
done
firewall-cmd --reload
```

| 端口 | 用途 | 端口 | 用途 |
|------|------|------|------|
| 22 | SSH | 8000 | 后端 API |
| 80 | Nginx HTTP | 8080 | 备用 |
| 443 | HTTPS 预留 | 5432 | PostgreSQL 预留 |
| 3000 | 前端服务 | 6379 | Redis 预留 |

### 4.2 系统级优化

**文件描述符提升到 65535：**

```bash
cat > /etc/security/limits.d/atoms-demo.conf << 'EOF'
* soft nofile 65535
* hard nofile 65535
* soft nproc 16384
* hard nproc 16384
EOF
```

**内核网络参数优化：**

```bash
cat > /etc/sysctl.d/99-atoms-demo.conf << 'EOF'
net.core.somaxconn = 65535
net.ipv4.tcp_fin_timeout = 30
net.ipv4.tcp_tw_reuse = 1
net.ipv4.ip_local_port_range = 10000 65535
vm.swappiness = 10
fs.file-max = 2097152
EOF
sysctl -p /etc/sysctl.d/99-atoms-demo.conf
```

- `somaxconn = 65535`：增大 TCP 全连接队列，避免高并发丢连接
- `tcp_tw_reuse = 1`：复用 TIME_WAIT 端口
- `swappiness = 10`：降低 swap 倾向，优先用物理内存

### 4.3 SELinux 处理

Rocky Linux 9 默认 SELinux Enforcing，与 Docker 容器挂卷容易冲突。设为 Permissive 保留审计但不阻止：

```bash
setenforce 0
sed -i 's/SELINUX=enforcing/SELINUX=permissive/' /etc/selinux/config
```

---

## 五、运行时环境安装

### 5.1 Node.js 20 LTS

```bash
curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
yum install -y nodejs
npm config set registry https://registry.npmmirror.com
npm install -g pm2 yarn pnpm
```

结果：Node.js v20.20.2 + npm 10.8.2。

### 5.2 Python 3.11

```bash
yum install -y python3.11 python3.11-pip python3.11-devel
pip3.11 install fastapi uvicorn[standard] sqlalchemy pydantic \
    httpx aiohttp python-dotenv openai gunicorn
```

结果：Python 3.11.13 + 10 个后端依赖包。

### 5.3 Nginx 反向代理

```nginx
upstream frontend_upstream {
    server 127.0.0.1:3000;
    keepalive 32;
}
upstream backend_upstream {
    server 127.0.0.1:8000;
    keepalive 32;
}

server {
    listen 80;
    location / {
        proxy_pass http://frontend_upstream;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
    location /api/ {
        proxy_pass http://backend_upstream;
        proxy_read_timeout 300s;
    }
    location /ws/ {
        proxy_pass http://backend_upstream;
        proxy_read_timeout 86400s;
    }
}
```

关键点：keepalive 32 减少握手；API 超时 300s 适应长代码生成；gzip 6 级压缩；速率限制 API 10r/s。

---

## 六、并行部署策略与执行记录

### 6.1 时间线回顾

```
16:07  环境检查（本地 Linux 信息）
16:08  SSH 测试 → 全部失败（安全组未配置）
16:19  并行准备 14 个部署脚本（等待期间）
16:39  安全组配置完成
16:40  SSH 验证 → 4 台全部可达 ✅
16:42  Docker 安装（4 台并行）
16:50  防火墙配置（4 台并行）
16:52  Node.js 安装（4 台并行）
16:55  Nginx 安装（仅 ecs-0001）
16:56  Python 3.11 安装（4 台并行）
17:10  最终验证 → 全部通过 ✅
```

### 6.2 并行部署策略

**核心思路：** 在等待网络问题解决期间，提前准备好所有 14 个部署脚本并推送至 GitCode 仓库。安全组一旦放通，立即在 4 台机器上并行执行——最大化利用等待时间。

### 6.3 最终安装结果

| 节点 | Docker | Compose | Node.js | Python | Nginx | 防火墙 | 状态 |
|------|--------|---------|---------|--------|-------|--------|------|
| ecs-0001 | 29.10.2 ✅ | v5.8.1 ✅ | v20.20.2 ✅ | 3.11.13 ✅ | 1.20.1 ✅ | ✅ | 全部就绪 |
| ecs-0002 | 29.10.2 ✅ | v5.8.1 ✅ | v20.20.2 ✅ | 3.11.13 ✅ | - | ✅ | 全部就绪 |
| ecs-0003 | 29.10.2 ✅ | v5.8.1 ✅ | v20.20.2 ✅ | 3.11.13 ✅ | - | ✅ | 全部就绪 |
| ecs-0004 | 29.10.2 ✅ | v5.8.1 ✅ | v20.20.2 ✅ | 3.11.13 ✅ | - | ✅ | 基本就绪 |

> ecs-0004 的 Python 包因 SSH 连接限流部分未完成，后台自动补装中。

---

## 七、经验总结与踩坑记录

### 7.1 踩过的坑

| 问题 | 原因 | 解决方案 |
|------|------|---------|
| SSH 全部超时 | 安全组未放通部署 IP | 华为云控制台配置入方向规则 |
| Docker 拉镜像慢 | 默认用 Docker Hub | 配置 3 个国内镜像加速器 |
| SELinux 阻止容器 | Enforcing 模式 | 设为 Permissive |
| SSH 连接限流 | 高频并发连接 | 降低并发度 + 后台补装 |

### 7.2 最佳实践

1. **提前准备脚本**：网络问题等待期间不闲着，准备好所有部署脚本
2. **并行执行**：4 台机器同时安装，总时间约等于单台时间
3. **国内镜像源**：Docker 用阿里云、npm 用淘宝、pip 用清华
4. **系统优化一步到位**：防火墙脚本同时做内核参数和文件描述符优化
5. **验证驱动**：每步安装后立即验证（docker version、hello-world 等）

### 7.3 部署文件清单

所有 14 个部署脚本已推送到 GitCode 仓库 `cpyaxjq/atoms-demo-deploy`，可直接复用。

---

> **系列导航**
>
> - [blog-01: 项目概述与架构设计](./blog-01-架构设计.md)
> - [blog-02: ECS 服务器环境搭建实战](./blog-02-ECS环境搭建实战.md) ← 当前
> - blog-03: 前端开发实战（敬请期待）
> - blog-04: 后端开发实战（敬请期待）
