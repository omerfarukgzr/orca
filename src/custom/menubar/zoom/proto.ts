// Minimal protobuf wire codec for iTerm2's API (port of Cave's ITermAPI/ProtoWire.swift).

export class ProtoWriter {
  private readonly out: number[] = []

  bytes(): Uint8Array {
    return Uint8Array.from(this.out)
  }

  private varint(value: number): void {
    let v = value
    while (v >= 0x80) {
      this.out.push((v % 0x80) | 0x80)
      v = Math.floor(v / 0x80)
    }
    this.out.push(v)
  }

  private tag(field: number, wireType: number): void {
    this.varint(field * 8 + wireType)
  }

  int(field: number, value: number): this {
    this.tag(field, 0)
    this.varint(value)
    return this
  }

  raw(field: number, value: Uint8Array): this {
    this.tag(field, 2)
    this.varint(value.length)
    for (const b of value) {
      this.out.push(b)
    }
    return this
  }

  string(field: number, value: string): this {
    return this.raw(field, new TextEncoder().encode(value))
  }

  message(field: number, build: (w: ProtoWriter) => void): this {
    const inner = new ProtoWriter()
    build(inner)
    return this.raw(field, inner.bytes())
  }
}

export type ProtoField = { field: number; int: number; data: Uint8Array }

const decoder = new TextDecoder()

export function protoString(data: Uint8Array): string {
  return decoder.decode(data)
}

/** Every top-level field of `bytes`; nested messages are read with another call on `data`. */
export function readProto(bytes: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = []
  let pos = 0
  const varint = (): number => {
    let result = 0
    let scale = 1
    for (let i = 0; i < 10; i++) {
      if (pos >= bytes.length) {
        throw new Error('truncated varint')
      }
      const b = bytes[pos++]
      result += (b & 0x7f) * scale
      if ((b & 0x80) === 0) {
        return result
      }
      scale *= 0x80
    }
    throw new Error('varint too long')
  }
  const take = (n: number): Uint8Array => {
    if (n < 0 || pos + n > bytes.length) {
      throw new Error('truncated field')
    }
    const slice = bytes.subarray(pos, pos + n)
    pos += n
    return slice
  }
  while (pos < bytes.length) {
    const key = varint()
    const field = Math.floor(key / 8)
    switch (key % 8) {
      case 0:
        fields.push({ field, int: varint(), data: new Uint8Array() })
        break
      case 1:
        take(8)
        fields.push({ field, int: 0, data: new Uint8Array() })
        break
      case 2:
        fields.push({ field, int: 0, data: take(varint()) })
        break
      case 5:
        take(4)
        fields.push({ field, int: 0, data: new Uint8Array() })
        break
      default:
        throw new Error(`unsupported wire type ${key % 8}`)
    }
  }
  return fields
}
