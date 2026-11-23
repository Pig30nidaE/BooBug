"""Called inside LLDB. Resolve trace PCs against the executable's DWARF."""
import json
import os
import time
import subprocess
import lldb


def emit(payload):
    os.write(1, ("BOOBUG " + json.dumps(payload) + "\n").encode("utf-8"))


def run(debugger):
    try:
        trace_program(debugger)
    except Exception:
        import traceback
        os.write(2, traceback.format_exc().encode())


def trace_program(debugger):
    target = debugger.GetSelectedTarget()
    module = target.GetModuleAtIndex(0)
    image_base = module.GetObjectFileHeaderAddress().GetFileAddress()
    work = os.environ["BOOBUG_WORK"]
    child_env = dict(os.environ, BOOBUG_TRACE=work + "/events", ASAN_OPTIONS="detect_leaks=0")
    with open(work + "/stdout", "wb") as out, open(work + "/stderr", "wb") as err:
        process = subprocess.Popen([work + "/program"], cwd=os.environ["BOOBUG_CWD"],
                                   env=child_env, stdin=subprocess.DEVNULL, stdout=out, stderr=err)
    started = time.monotonic()
    cache = {}
    thread_ids = {}
    def drain(stream):
        for row in stream:
            kind, tid, pc, pointer, size = row.split()[:5]
            if kind == "limit":
                emit({"type":"notice","text":"Trace limit reached (20,000 events)."})
                continue
            if pc not in cache:
                address = module.ResolveFileAddress(image_base + int(pc, 16))
                line = address.GetLineEntry()
                symbol = address.GetFunction().GetName() or address.GetSymbol().GetName()
                cache[pc] = (symbol or "?", line.GetLine() if line.IsValid() else 0)
            name, line = cache[pc]
            thread = thread_ids.setdefault(tid, len(thread_ids) + 1)
            emit({"type":"event","kind":kind,"thread":thread,"tid":tid,"fn":name,
                  "line":line,"ptr":pointer,"bytes":int(size)})
    try:
        with open(work + "/events", encoding="ascii") as stream:
            while True:
                drain(stream)
                if process.poll() is not None:
                    break
                if os.path.exists(work + "/cancel"):
                    emit({"type":"notice","text":"Execution cancelled."})
                    break
                if time.monotonic() - started > 15:
                    emit({"type":"notice","text":"15 second execution limit reached."})
                    break
                if any(os.path.exists(work+"/"+n) and os.path.getsize(work+"/"+n)>1048576 for n in ("stdout","stderr")):
                    emit({"type":"notice","text":"Program output exceeded 1 MiB."})
                    break
                time.sleep(.035)
            drain(stream)
        if process.poll() is None:
            process.kill()
            process.wait()
        emit({"type":"result","code":process.returncode})
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
