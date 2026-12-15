"""Check the exact HFS+ layout produced by makehybrid -hfs for local candidates.

Only normalize the default (-1,-1) icon position on ordinary files/folders
in a new staging image. Never touch links, other Finder flags or file data.
"""
import argparse
import mmap
import os
from pathlib import Path
import stat


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(image, root, normalize):
    # This is deliberately not a general HFS driver. Fail on other layouts.
    with image.open('r+b' if normalize else 'rb') as f, mmap.mmap(
        f.fileno(), 0, access=mmap.ACCESS_WRITE if normalize else mmap.ACCESS_READ
    ) as data:
        def number(offset, size=4):
            return int.from_bytes(data[offset:offset+size], 'big')

        base = 32768
        header = base + 1024
        require(data[header:header+2] == b'H+' and number(header+40) == 2048, 'layout')
        fork = header + 272
        catalog = base + number(fork+16)*2048
        length = number(fork, 8)
        require(length <= number(fork+20)*2048 and catalog+length <= len(data), 'catalog')
        size = number(catalog+32, 2)
        require(size in (4096, 8192, 16384, 32768), 'node size')
        index = number(catalog+24)
        seen, changes, folders, records = set(), [], {}, []
        while index:
            require(index not in seen and (index+1)*size <= length, 'leaf chain')
            seen.add(index)
            node = catalog + index*size
            require(data[node+8] == 255, 'expected leaf')
            index = number(node)
            for i in range(number(node+10, 2)):
                key = node + number(node+size-2*i-2, 2)
                record = key + 2 + number(key, 2)
                require(node+14 <= key < record <= node+size-8, 'key')
                kind = number(record, 2)
                if kind not in (1, 2):
                    continue
                require(record + (88 if kind == 1 else 248) <= node+size, 'record')
                name = data[key+8:record].decode('utf-16-be')
                require(name not in ('', '.', '..') and '/' not in name, 'name')
                parent = number(key+2)
                mode = number(record+42, 2)
                if kind == 1:
                    folders[number(record+8)] = (parent, name)
                else:
                    records.append((parent, name, mode, record+88))
                if stat.S_ISLNK(mode):
                    continue
                info = data[record+48:record+80]
                if normalize and info == bytes(10)+b'\xff'*4+bytes(18):
                    changes.append(record+58)
                else:
                    require(info == bytes(32), 'unexpected FinderInfo: '+name)

        expected = {p.relative_to(root) for p in root.rglob('*') if p.is_symlink() or p.is_file()}
        for parent, name, mode, fork in records:
            relative = Path(name)
            for _ in range(len(folders)):
                if parent == 2:
                    break
                parent, part = folders[parent]
                relative = Path(part)/relative
            require(parent == 2 and relative in expected, str(relative))
            expected.remove(relative)
            source = root/relative
            require((source.lstat().st_mode ^ mode) & 0o170111 == 0, str(relative))
            content = os.readlink(source).encode() if stat.S_ISLNK(mode) else source.read_bytes()
            require(len(content) == number(fork, 8), 'size')
            pos = 0
            for ext in range(fork+16, fork+80, 8):
                start = base + number(ext)*2048
                count = min(number(ext+4)*2048, len(content)-pos)
                require(content[pos:pos+count] == data[start:start+count], str(relative))
                pos += count
            require(pos == len(content), 'extents')
        require(not expected, 'missing files')
        for offset in changes:
            data[offset:offset+4] = bytes(4)
        print(len(records), 'files and links checked,', len(changes), 'icon positions reset')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('image', type=Path)
    parser.add_argument('source', type=Path)
    parser.add_argument('--normalize', action='store_true')
    args = parser.parse_args()
    verify(args.image, args.source, args.normalize)
