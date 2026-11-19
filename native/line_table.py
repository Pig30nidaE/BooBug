"""Read the linked executable's DWARF before launch, relative to its image base."""
import json
import os


def export(target):
    module = target.GetModuleAtIndex(0)
    base = module.GetObjectFileHeaderAddress().GetFileAddress()
    result = []
    sources = {os.path.realpath(file): file for file in json.loads(os.environ["BOOBUG_SOURCES"])}
    for unit in module.compile_unit_iter():
        for entry in unit:
            address = entry.GetStartAddress()
            file = sources.get(os.path.realpath(entry.GetFileSpec().fullpath or ""))
            if not file:
                continue
            name = address.GetFunction().GetName() or address.GetSymbol().GetName()
            if name and entry.GetLine():
                result.append([address.GetFileAddress()-base, entry.GetEndAddress().GetFileAddress()-base,
                               name, entry.GetLine(), file])
    with open(os.environ["BOOBUG_LINES"], "w") as out:
        json.dump(sorted(result), out)
