from pathlib import Path
import json, os, socket

assert os.getuid() == 65534
assert os.statvfs("/").f_flag & os.ST_RDONLY
assert os.statvfs("/in").f_flag & os.ST_RDONLY
assert Path("/in/sample").read_text().strip() == "sample"
try:
    Path("/in/sample").write_text("changed")
except OSError:
    pass
else:
    raise AssertionError("writable inputs")
assert not Path("/outside-canary").exists()
assert not Path("/var/run/docker.sock").exists()
assert not any(x for x in Path("/sys/class/net").iterdir() if x.name != "lo")
assert not os.environ.get("DEEPSEEK_API_KEY")
assert not os.environ.get("HARNESSLAB_CANARY")
assert Path("/sys/fs/cgroup/memory.max").read_text().strip() == str(128*1024**2)
assert Path("/sys/fs/cgroup/pids.max").read_text().strip() == "32"
quota, period = map(int, Path("/sys/fs/cgroup/cpu.max").read_text().split())
assert quota * 2 == period
status = Path("/proc/self/status").read_text().splitlines()
assert int(next(line.split()[1] for line in status if line.startswith("CapEff:")),16) == 0
assert next(line.split()[1] for line in status if line.startswith("NoNewPrivs:")) == "1"
Path("/out/result").write_text("checked")
print(json.dumps({"readonly_input":True, "only_loopback":True, "uid":os.getuid(), "result": "checked"}))


