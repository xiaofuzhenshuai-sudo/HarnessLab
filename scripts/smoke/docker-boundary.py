from pathlib import Path
import json, os, socket

assert os.getuid() == 65534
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
Path("/out/result").write_text("checked")
print(json.dumps({"readonly_input":True, "only_loopback":True, "uid":os.getuid(), "result": "checked"}))
