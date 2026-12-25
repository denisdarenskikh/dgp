/* @noble/hashes 1.8.0, portable distribution.
The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

*/
const nobleArgon2id = (() => {
const modules = {};
modules.utils = (() => {
const {crypto} = globalThis;
function isBytes(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === 'Uint8Array';
}
function anumber(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('positive integer expected, got ' + n);
}
function abytes(b, ...lengths) {
    if (!isBytes(b)) throw new Error('Uint8Array expected');
    if (lengths.length > 0 && !lengths.includes(b.length)) throw new Error('Uint8Array expected of length ' + lengths + ', got length=' + b.length);
}
function ahash(h) {
    if (typeof h !== 'function' || typeof h.create !== 'function') throw new Error('Hash should be wrapped by utils.createHasher');
    anumber(h.outputLen);
    anumber(h.blockLen);
}
function aexists(instance, checkFinished = true) {
    if (instance.destroyed) throw new Error('Hash instance has been destroyed');
    if (checkFinished && instance.finished) throw new Error('Hash#digest() has already been called');
}
function aoutput(out, instance) {
    abytes(out);
    const min = instance.outputLen;
    if (out.length < min) {
        throw new Error('digestInto() expects output buffer of length at least ' + min);
    }
}
function u8(arr) {
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean(...arrays) {
    for(let i = 0; i < arrays.length; i++){
        arrays[i].fill(0);
    }
}
function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function rotr(word, shift) {
    return word << 32 - shift | word >>> shift;
}
function rotl(word, shift) {
    return word << shift | word >>> 32 - shift >>> 0;
}
const isLE = (()=>new Uint8Array(new Uint32Array([
        0x11223344
    ]).buffer)[0] === 0x44)();
function byteSwap(word) {
    return word << 24 & 0xff000000 | word << 8 & 0xff0000 | word >>> 8 & 0xff00 | word >>> 24 & 0xff;
}
const swap8IfBE = isLE ? (n)=>n : (n)=>byteSwap(n);
const byteSwapIfBE = swap8IfBE;
function byteSwap32(arr) {
    for(let i = 0; i < arr.length; i++){
        arr[i] = byteSwap(arr[i]);
    }
    return arr;
}
const swap32IfBE = isLE ? (u)=>u : byteSwap32;
const hasHexBuiltin = (()=>typeof Uint8Array.from([]).toHex === 'function' && typeof Uint8Array.fromHex === 'function')();
const hexes = Array.from({
    length: 256
}, (_, i)=>i.toString(16).padStart(2, '0'));
function bytesToHex(bytes) {
    abytes(bytes);
    if (hasHexBuiltin) return bytes.toHex();
    let hex = '';
    for(let i = 0; i < bytes.length; i++){
        hex += hexes[bytes[i]];
    }
    return hex;
}
const asciis = {
    _0: 48,
    _9: 57,
    A: 65,
    F: 70,
    a: 97,
    f: 102
};
function asciiToBase16(ch) {
    if (ch >= asciis._0 && ch <= asciis._9) return ch - asciis._0;
    if (ch >= asciis.A && ch <= asciis.F) return ch - (asciis.A - 10);
    if (ch >= asciis.a && ch <= asciis.f) return ch - (asciis.a - 10);
    return;
}
function hexToBytes(hex) {
    if (typeof hex !== 'string') throw new Error('hex string expected, got ' + typeof hex);
    if (hasHexBuiltin) return Uint8Array.fromHex(hex);
    const hl = hex.length;
    const al = hl / 2;
    if (hl % 2) throw new Error('hex string expected, got unpadded hex of length ' + hl);
    const array = new Uint8Array(al);
    for(let ai = 0, hi = 0; ai < al; ai++, hi += 2){
        const n1 = asciiToBase16(hex.charCodeAt(hi));
        const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
        if (n1 === undefined || n2 === undefined) {
            const char = hex[hi] + hex[hi + 1];
            throw new Error('hex string expected, got non-hex character "' + char + '" at index ' + hi);
        }
        array[ai] = n1 * 16 + n2;
    }
    return array;
}
const nextTick = async ()=>{};
async function asyncLoop(iters, tick, cb) {
    let ts = Date.now();
    for(let i = 0; i < iters; i++){
        cb(i);
        const diff = Date.now() - ts;
        if (diff >= 0 && diff < tick) continue;
        await nextTick();
        ts += diff;
    }
}
function utf8ToBytes(str) {
    if (typeof str !== 'string') throw new Error('string expected');
    return new Uint8Array(new TextEncoder().encode(str));
}
function bytesToUtf8(bytes) {
    return new TextDecoder().decode(bytes);
}
function toBytes(data) {
    if (typeof data === 'string') data = utf8ToBytes(data);
    abytes(data);
    return data;
}
function kdfInputToBytes(data) {
    if (typeof data === 'string') data = utf8ToBytes(data);
    abytes(data);
    return data;
}
function concatBytes(...arrays) {
    let sum = 0;
    for(let i = 0; i < arrays.length; i++){
        const a = arrays[i];
        abytes(a);
        sum += a.length;
    }
    const res = new Uint8Array(sum);
    for(let i = 0, pad = 0; i < arrays.length; i++){
        const a = arrays[i];
        res.set(a, pad);
        pad += a.length;
    }
    return res;
}
function checkOpts(defaults, opts) {
    if (opts !== undefined && ({}).toString.call(opts) !== '[object Object]') throw new Error('options should be object or undefined');
    const merged = Object.assign(defaults, opts);
    return merged;
}
class Hash {
}
function createHasher(hashCons) {
    const hashC = (msg)=>hashCons().update(toBytes(msg)).digest();
    const tmp = hashCons();
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = ()=>hashCons();
    return hashC;
}
function createOptHasher(hashCons) {
    const hashC = (msg, opts)=>hashCons(opts).update(toBytes(msg)).digest();
    const tmp = hashCons({});
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (opts)=>hashCons(opts);
    return hashC;
}
function createXOFer(hashCons) {
    const hashC = (msg, opts)=>hashCons(opts).update(toBytes(msg)).digest();
    const tmp = hashCons({});
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (opts)=>hashCons(opts);
    return hashC;
}
const wrapConstructor = createHasher;
const wrapConstructorWithOpts = createOptHasher;
const wrapXOFConstructorWithOpts = createXOFer;
function randomBytes(bytesLength = 32) {
    if (crypto && typeof crypto.getRandomValues === 'function') {
        return crypto.getRandomValues(new Uint8Array(bytesLength));
    }
    if (crypto && typeof crypto.randomBytes === 'function') {
        return Uint8Array.from(crypto.randomBytes(bytesLength));
    }
    throw new Error('crypto.getRandomValues must be defined');
}

return {isBytes,anumber,abytes,ahash,aexists,aoutput,u8,u32,clean,createView,rotr,rotl,isLE,byteSwap,swap8IfBE,byteSwapIfBE,byteSwap32,swap32IfBE,bytesToHex,hexToBytes,nextTick,asyncLoop,utf8ToBytes,bytesToUtf8,toBytes,kdfInputToBytes,concatBytes,checkOpts,Hash,createHasher,createOptHasher,createXOFer,wrapConstructor,wrapConstructorWithOpts,wrapXOFConstructorWithOpts,randomBytes};
})();
modules._u64 = (() => {
const U32_MASK64 = BigInt(2 ** 32 - 1);
const _32n = BigInt(32);
function fromBig(n, le = false) {
    if (le) return {
        h: Number(n & U32_MASK64),
        l: Number(n >> _32n & U32_MASK64)
    };
    return {
        h: Number(n >> _32n & U32_MASK64) | 0,
        l: Number(n & U32_MASK64) | 0
    };
}
function split(lst, le = false) {
    const len = lst.length;
    let Ah = new Uint32Array(len);
    let Al = new Uint32Array(len);
    for(let i = 0; i < len; i++){
        const { h, l } = fromBig(lst[i], le);
        [Ah[i], Al[i]] = [
            h,
            l
        ];
    }
    return [
        Ah,
        Al
    ];
}
const toBig = (h, l)=>BigInt(h >>> 0) << _32n | BigInt(l >>> 0);
const shrSH = (h, _l, s)=>h >>> s;
const shrSL = (h, l, s)=>h << 32 - s | l >>> s;
const rotrSH = (h, l, s)=>h >>> s | l << 32 - s;
const rotrSL = (h, l, s)=>h << 32 - s | l >>> s;
const rotrBH = (h, l, s)=>h << 64 - s | l >>> s - 32;
const rotrBL = (h, l, s)=>h >>> s - 32 | l << 64 - s;
const rotr32H = (_h, l)=>l;
const rotr32L = (h, _l)=>h;
const rotlSH = (h, l, s)=>h << s | l >>> 32 - s;
const rotlSL = (h, l, s)=>l << s | h >>> 32 - s;
const rotlBH = (h, l, s)=>l << s - 32 | h >>> 64 - s;
const rotlBL = (h, l, s)=>h << s - 32 | l >>> 64 - s;
function add(Ah, Al, Bh, Bl) {
    const l = (Al >>> 0) + (Bl >>> 0);
    return {
        h: Ah + Bh + (l / 2 ** 32 | 0) | 0,
        l: l | 0
    };
}
const add3L = (Al, Bl, Cl)=>(Al >>> 0) + (Bl >>> 0) + (Cl >>> 0);
const add3H = (low, Ah, Bh, Ch)=>Ah + Bh + Ch + (low / 2 ** 32 | 0) | 0;
const add4L = (Al, Bl, Cl, Dl)=>(Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0);
const add4H = (low, Ah, Bh, Ch, Dh)=>Ah + Bh + Ch + Dh + (low / 2 ** 32 | 0) | 0;
const add5L = (Al, Bl, Cl, Dl, El)=>(Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0) + (El >>> 0);
const add5H = (low, Ah, Bh, Ch, Dh, Eh)=>Ah + Bh + Ch + Dh + Eh + (low / 2 ** 32 | 0) | 0;

const u64 = {
    fromBig,
    split,
    toBig,
    shrSH,
    shrSL,
    rotrSH,
    rotrSL,
    rotrBH,
    rotrBL,
    rotr32H,
    rotr32L,
    rotlSH,
    rotlSL,
    rotlBH,
    rotlBL,
    add,
    add3L,
    add3H,
    add4L,
    add4H,
    add5H,
    add5L
};


return {add,add3H,add3L,add4H,add4L,add5H,add5L,fromBig,rotlBH,rotlBL,rotlSH,rotlSL,rotr32H,rotr32L,rotrBH,rotrBL,rotrSH,rotrSL,shrSH,shrSL,split,toBig};
})();
modules._blake = (() => {
const { rotr } = modules.utils;
const BSIGMA = Uint8Array.from([
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    14,
    10,
    4,
    8,
    9,
    15,
    13,
    6,
    1,
    12,
    0,
    2,
    11,
    7,
    5,
    3,
    11,
    8,
    12,
    0,
    5,
    2,
    15,
    13,
    10,
    14,
    3,
    6,
    7,
    1,
    9,
    4,
    7,
    9,
    3,
    1,
    13,
    12,
    11,
    14,
    2,
    6,
    5,
    10,
    4,
    0,
    15,
    8,
    9,
    0,
    5,
    7,
    2,
    4,
    10,
    15,
    14,
    1,
    11,
    12,
    6,
    8,
    3,
    13,
    2,
    12,
    6,
    10,
    0,
    11,
    8,
    3,
    4,
    13,
    7,
    5,
    15,
    14,
    1,
    9,
    12,
    5,
    1,
    15,
    14,
    13,
    4,
    10,
    0,
    7,
    6,
    3,
    9,
    2,
    8,
    11,
    13,
    11,
    7,
    14,
    12,
    1,
    3,
    9,
    5,
    0,
    15,
    4,
    8,
    6,
    2,
    10,
    6,
    15,
    14,
    9,
    11,
    3,
    0,
    8,
    12,
    2,
    13,
    7,
    1,
    4,
    10,
    5,
    10,
    2,
    8,
    4,
    7,
    6,
    1,
    5,
    15,
    11,
    9,
    14,
    3,
    12,
    13,
    0,
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    14,
    10,
    4,
    8,
    9,
    15,
    13,
    6,
    1,
    12,
    0,
    2,
    11,
    7,
    5,
    3,
    11,
    8,
    12,
    0,
    5,
    2,
    15,
    13,
    10,
    14,
    3,
    6,
    7,
    1,
    9,
    4,
    7,
    9,
    3,
    1,
    13,
    12,
    11,
    14,
    2,
    6,
    5,
    10,
    4,
    0,
    15,
    8,
    9,
    0,
    5,
    7,
    2,
    4,
    10,
    15,
    14,
    1,
    11,
    12,
    6,
    8,
    3,
    13,
    2,
    12,
    6,
    10,
    0,
    11,
    8,
    3,
    4,
    13,
    7,
    5,
    15,
    14,
    1,
    9
]);
function G1s(a, b, c, d, x) {
    a = a + b + x | 0;
    d = rotr(d ^ a, 16);
    c = c + d | 0;
    b = rotr(b ^ c, 12);
    return {
        a,
        b,
        c,
        d
    };
}
function G2s(a, b, c, d, x) {
    a = a + b + x | 0;
    d = rotr(d ^ a, 8);
    c = c + d | 0;
    b = rotr(b ^ c, 7);
    return {
        a,
        b,
        c,
        d
    };
}

return {BSIGMA,G1s,G2s};
})();
modules._md = (() => {
const { Hash, abytes, aexists, aoutput, clean, createView, toBytes } = modules.utils;
function setBigUint64(view, byteOffset, value, isLE) {
    if (typeof view.setBigUint64 === 'function') return view.setBigUint64(byteOffset, value, isLE);
    const _32n = BigInt(32);
    const _u32_max = BigInt(0xffffffff);
    const wh = Number(value >> _32n & _u32_max);
    const wl = Number(value & _u32_max);
    const h = isLE ? 4 : 0;
    const l = isLE ? 0 : 4;
    view.setUint32(byteOffset + h, wh, isLE);
    view.setUint32(byteOffset + l, wl, isLE);
}
function Chi(a, b, c) {
    return a & b ^ ~a & c;
}
function Maj(a, b, c) {
    return a & b ^ a & c ^ b & c;
}
class HashMD extends Hash {
    blockLen;
    outputLen;
    padOffset;
    isLE;
    buffer;
    view;
    finished = false;
    length = 0;
    pos = 0;
    destroyed = false;
    constructor(blockLen, outputLen, padOffset, isLE){
        super();
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.padOffset = padOffset;
        this.isLE = isLE;
        this.buffer = new Uint8Array(blockLen);
        this.view = createView(this.buffer);
    }
    update(data) {
        aexists(this);
        data = toBytes(data);
        abytes(data);
        const { view, buffer, blockLen } = this;
        const len = data.length;
        for(let pos = 0; pos < len;){
            const take = Math.min(blockLen - this.pos, len - pos);
            if (take === blockLen) {
                const dataView = createView(data);
                for(; blockLen <= len - pos; pos += blockLen)this.process(dataView, pos);
                continue;
            }
            buffer.set(data.subarray(pos, pos + take), this.pos);
            this.pos += take;
            pos += take;
            if (this.pos === blockLen) {
                this.process(view, 0);
                this.pos = 0;
            }
        }
        this.length += data.length;
        this.roundClean();
        return this;
    }
    digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        const { buffer, view, blockLen, isLE } = this;
        let { pos } = this;
        buffer[pos++] = 0b10000000;
        clean(this.buffer.subarray(pos));
        if (this.padOffset > blockLen - pos) {
            this.process(view, 0);
            pos = 0;
        }
        for(let i = pos; i < blockLen; i++)buffer[i] = 0;
        setBigUint64(view, blockLen - 8, BigInt(this.length * 8), isLE);
        this.process(view, 0);
        const oview = createView(out);
        const len = this.outputLen;
        if (len % 4) throw new Error('_sha2: outputLen should be aligned to 32bit');
        const outLen = len / 4;
        const state = this.get();
        if (outLen > state.length) throw new Error('_sha2: outputLen bigger than state');
        for(let i = 0; i < outLen; i++)oview.setUint32(4 * i, state[i], isLE);
    }
    digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
    }
    _cloneInto(to) {
        to ||= new this.constructor();
        to.set(...this.get());
        const { blockLen, buffer, length, finished, destroyed, pos } = this;
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        if (length % blockLen) to.buffer.set(buffer);
        return to;
    }
    clone() {
        return this._cloneInto();
    }
}
const SHA256_IV = Uint32Array.from([
    0x6a09e667,
    0xbb67ae85,
    0x3c6ef372,
    0xa54ff53a,
    0x510e527f,
    0x9b05688c,
    0x1f83d9ab,
    0x5be0cd19
]);
const SHA224_IV = Uint32Array.from([
    0xc1059ed8,
    0x367cd507,
    0x3070dd17,
    0xf70e5939,
    0xffc00b31,
    0x68581511,
    0x64f98fa7,
    0xbefa4fa4
]);
const SHA384_IV = Uint32Array.from([
    0xcbbb9d5d,
    0xc1059ed8,
    0x629a292a,
    0x367cd507,
    0x9159015a,
    0x3070dd17,
    0x152fecd8,
    0xf70e5939,
    0x67332667,
    0xffc00b31,
    0x8eb44a87,
    0x68581511,
    0xdb0c2e0d,
    0x64f98fa7,
    0x47b5481d,
    0xbefa4fa4
]);
const SHA512_IV = Uint32Array.from([
    0x6a09e667,
    0xf3bcc908,
    0xbb67ae85,
    0x84caa73b,
    0x3c6ef372,
    0xfe94f82b,
    0xa54ff53a,
    0x5f1d36f1,
    0x510e527f,
    0xade682d1,
    0x9b05688c,
    0x2b3e6c1f,
    0x1f83d9ab,
    0xfb41bd6b,
    0x5be0cd19,
    0x137e2179
]);

return {setBigUint64,Chi,Maj,HashMD,SHA256_IV,SHA224_IV,SHA384_IV,SHA512_IV};
})();
modules.blake2 = (() => {
const { BSIGMA, G1s, G2s } = modules._blake;
const { SHA256_IV } = modules._md;
const u64 = modules._u64;
const { abytes, aexists, anumber, aoutput, clean, createOptHasher, Hash, swap32IfBE, swap8IfBE, toBytes, u32 } = modules.utils;
const B2B_IV = Uint32Array.from([
    0xf3bcc908,
    0x6a09e667,
    0x84caa73b,
    0xbb67ae85,
    0xfe94f82b,
    0x3c6ef372,
    0x5f1d36f1,
    0xa54ff53a,
    0xade682d1,
    0x510e527f,
    0x2b3e6c1f,
    0x9b05688c,
    0xfb41bd6b,
    0x1f83d9ab,
    0x137e2179,
    0x5be0cd19
]);
const BBUF = new Uint32Array(32);
function G1b(a, b, c, d, msg, x) {
    const Xl = msg[x], Xh = msg[x + 1];
    let Al = BBUF[2 * a], Ah = BBUF[2 * a + 1];
    let Bl = BBUF[2 * b], Bh = BBUF[2 * b + 1];
    let Cl = BBUF[2 * c], Ch = BBUF[2 * c + 1];
    let Dl = BBUF[2 * d], Dh = BBUF[2 * d + 1];
    let ll = u64.add3L(Al, Bl, Xl);
    Ah = u64.add3H(ll, Ah, Bh, Xh);
    Al = ll | 0;
    ({ Dh, Dl } = {
        Dh: Dh ^ Ah,
        Dl: Dl ^ Al
    });
    ({ Dh, Dl } = {
        Dh: u64.rotr32H(Dh, Dl),
        Dl: u64.rotr32L(Dh, Dl)
    });
    ({ h: Ch, l: Cl } = u64.add(Ch, Cl, Dh, Dl));
    ({ Bh, Bl } = {
        Bh: Bh ^ Ch,
        Bl: Bl ^ Cl
    });
    ({ Bh, Bl } = {
        Bh: u64.rotrSH(Bh, Bl, 24),
        Bl: u64.rotrSL(Bh, Bl, 24)
    });
    BBUF[2 * a] = Al, BBUF[2 * a + 1] = Ah;
    BBUF[2 * b] = Bl, BBUF[2 * b + 1] = Bh;
    BBUF[2 * c] = Cl, BBUF[2 * c + 1] = Ch;
    BBUF[2 * d] = Dl, BBUF[2 * d + 1] = Dh;
}
function G2b(a, b, c, d, msg, x) {
    const Xl = msg[x], Xh = msg[x + 1];
    let Al = BBUF[2 * a], Ah = BBUF[2 * a + 1];
    let Bl = BBUF[2 * b], Bh = BBUF[2 * b + 1];
    let Cl = BBUF[2 * c], Ch = BBUF[2 * c + 1];
    let Dl = BBUF[2 * d], Dh = BBUF[2 * d + 1];
    let ll = u64.add3L(Al, Bl, Xl);
    Ah = u64.add3H(ll, Ah, Bh, Xh);
    Al = ll | 0;
    ({ Dh, Dl } = {
        Dh: Dh ^ Ah,
        Dl: Dl ^ Al
    });
    ({ Dh, Dl } = {
        Dh: u64.rotrSH(Dh, Dl, 16),
        Dl: u64.rotrSL(Dh, Dl, 16)
    });
    ({ h: Ch, l: Cl } = u64.add(Ch, Cl, Dh, Dl));
    ({ Bh, Bl } = {
        Bh: Bh ^ Ch,
        Bl: Bl ^ Cl
    });
    ({ Bh, Bl } = {
        Bh: u64.rotrBH(Bh, Bl, 63),
        Bl: u64.rotrBL(Bh, Bl, 63)
    });
    BBUF[2 * a] = Al, BBUF[2 * a + 1] = Ah;
    BBUF[2 * b] = Bl, BBUF[2 * b + 1] = Bh;
    BBUF[2 * c] = Cl, BBUF[2 * c + 1] = Ch;
    BBUF[2 * d] = Dl, BBUF[2 * d + 1] = Dh;
}
function checkBlake2Opts(outputLen, opts = {}, keyLen, saltLen, persLen) {
    anumber(keyLen);
    if (outputLen < 0 || outputLen > keyLen) throw new Error('outputLen bigger than keyLen');
    const { key, salt, personalization } = opts;
    if (key !== undefined && (key.length < 1 || key.length > keyLen)) throw new Error('key length must be undefined or 1..' + keyLen);
    if (salt !== undefined && salt.length !== saltLen) throw new Error('salt must be undefined or ' + saltLen);
    if (personalization !== undefined && personalization.length !== persLen) throw new Error('personalization must be undefined or ' + persLen);
}
class BLAKE2 extends Hash {
    buffer;
    buffer32;
    finished = false;
    destroyed = false;
    length = 0;
    pos = 0;
    blockLen;
    outputLen;
    constructor(blockLen, outputLen){
        super();
        anumber(blockLen);
        anumber(outputLen);
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.buffer = new Uint8Array(blockLen);
        this.buffer32 = u32(this.buffer);
    }
    update(data) {
        aexists(this);
        data = toBytes(data);
        abytes(data);
        const { blockLen, buffer, buffer32 } = this;
        const len = data.length;
        const offset = data.byteOffset;
        const buf = data.buffer;
        for(let pos = 0; pos < len;){
            if (this.pos === blockLen) {
                swap32IfBE(buffer32);
                this.compress(buffer32, 0, false);
                swap32IfBE(buffer32);
                this.pos = 0;
            }
            const take = Math.min(blockLen - this.pos, len - pos);
            const dataOffset = offset + pos;
            if (take === blockLen && !(dataOffset % 4) && pos + take < len) {
                const data32 = new Uint32Array(buf, dataOffset, Math.floor((len - pos) / 4));
                swap32IfBE(data32);
                for(let pos32 = 0; pos + blockLen < len; pos32 += buffer32.length, pos += blockLen){
                    this.length += blockLen;
                    this.compress(data32, pos32, false);
                }
                swap32IfBE(data32);
                continue;
            }
            buffer.set(data.subarray(pos, pos + take), this.pos);
            this.pos += take;
            this.length += take;
            pos += take;
        }
        return this;
    }
    digestInto(out) {
        aexists(this);
        aoutput(out, this);
        const { pos, buffer32 } = this;
        this.finished = true;
        clean(this.buffer.subarray(pos));
        swap32IfBE(buffer32);
        this.compress(buffer32, 0, true);
        swap32IfBE(buffer32);
        const out32 = u32(out);
        this.get().forEach((v, i)=>out32[i] = swap8IfBE(v));
    }
    digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
    }
    _cloneInto(to) {
        const { buffer, length, finished, destroyed, outputLen, pos } = this;
        to ||= new this.constructor({
            dkLen: outputLen
        });
        to.set(...this.get());
        to.buffer.set(buffer);
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        to.outputLen = outputLen;
        return to;
    }
    clone() {
        return this._cloneInto();
    }
}
class BLAKE2b extends BLAKE2 {
    v0l = B2B_IV[0] | 0;
    v0h = B2B_IV[1] | 0;
    v1l = B2B_IV[2] | 0;
    v1h = B2B_IV[3] | 0;
    v2l = B2B_IV[4] | 0;
    v2h = B2B_IV[5] | 0;
    v3l = B2B_IV[6] | 0;
    v3h = B2B_IV[7] | 0;
    v4l = B2B_IV[8] | 0;
    v4h = B2B_IV[9] | 0;
    v5l = B2B_IV[10] | 0;
    v5h = B2B_IV[11] | 0;
    v6l = B2B_IV[12] | 0;
    v6h = B2B_IV[13] | 0;
    v7l = B2B_IV[14] | 0;
    v7h = B2B_IV[15] | 0;
    constructor(opts = {}){
        const olen = opts.dkLen === undefined ? 64 : opts.dkLen;
        super(128, olen);
        checkBlake2Opts(olen, opts, 64, 16, 16);
        let { key, personalization, salt } = opts;
        let keyLength = 0;
        if (key !== undefined) {
            key = toBytes(key);
            keyLength = key.length;
        }
        this.v0l ^= this.outputLen | keyLength << 8 | 0x01 << 16 | 0x01 << 24;
        if (salt !== undefined) {
            salt = toBytes(salt);
            const slt = u32(salt);
            this.v4l ^= swap8IfBE(slt[0]);
            this.v4h ^= swap8IfBE(slt[1]);
            this.v5l ^= swap8IfBE(slt[2]);
            this.v5h ^= swap8IfBE(slt[3]);
        }
        if (personalization !== undefined) {
            personalization = toBytes(personalization);
            const pers = u32(personalization);
            this.v6l ^= swap8IfBE(pers[0]);
            this.v6h ^= swap8IfBE(pers[1]);
            this.v7l ^= swap8IfBE(pers[2]);
            this.v7h ^= swap8IfBE(pers[3]);
        }
        if (key !== undefined) {
            const tmp = new Uint8Array(this.blockLen);
            tmp.set(key);
            this.update(tmp);
        }
    }
    get() {
        let { v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h } = this;
        return [
            v0l,
            v0h,
            v1l,
            v1h,
            v2l,
            v2h,
            v3l,
            v3h,
            v4l,
            v4h,
            v5l,
            v5h,
            v6l,
            v6h,
            v7l,
            v7h
        ];
    }
    set(v0l, v0h, v1l, v1h, v2l, v2h, v3l, v3h, v4l, v4h, v5l, v5h, v6l, v6h, v7l, v7h) {
        this.v0l = v0l | 0;
        this.v0h = v0h | 0;
        this.v1l = v1l | 0;
        this.v1h = v1h | 0;
        this.v2l = v2l | 0;
        this.v2h = v2h | 0;
        this.v3l = v3l | 0;
        this.v3h = v3h | 0;
        this.v4l = v4l | 0;
        this.v4h = v4h | 0;
        this.v5l = v5l | 0;
        this.v5h = v5h | 0;
        this.v6l = v6l | 0;
        this.v6h = v6h | 0;
        this.v7l = v7l | 0;
        this.v7h = v7h | 0;
    }
    compress(msg, offset, isLast) {
        this.get().forEach((v, i)=>BBUF[i] = v);
        BBUF.set(B2B_IV, 16);
        let { h, l } = u64.fromBig(BigInt(this.length));
        BBUF[24] = B2B_IV[8] ^ l;
        BBUF[25] = B2B_IV[9] ^ h;
        if (isLast) {
            BBUF[28] = ~BBUF[28];
            BBUF[29] = ~BBUF[29];
        }
        let j = 0;
        const s = BSIGMA;
        for(let i = 0; i < 12; i++){
            G1b(0, 4, 8, 12, msg, offset + 2 * s[j++]);
            G2b(0, 4, 8, 12, msg, offset + 2 * s[j++]);
            G1b(1, 5, 9, 13, msg, offset + 2 * s[j++]);
            G2b(1, 5, 9, 13, msg, offset + 2 * s[j++]);
            G1b(2, 6, 10, 14, msg, offset + 2 * s[j++]);
            G2b(2, 6, 10, 14, msg, offset + 2 * s[j++]);
            G1b(3, 7, 11, 15, msg, offset + 2 * s[j++]);
            G2b(3, 7, 11, 15, msg, offset + 2 * s[j++]);
            G1b(0, 5, 10, 15, msg, offset + 2 * s[j++]);
            G2b(0, 5, 10, 15, msg, offset + 2 * s[j++]);
            G1b(1, 6, 11, 12, msg, offset + 2 * s[j++]);
            G2b(1, 6, 11, 12, msg, offset + 2 * s[j++]);
            G1b(2, 7, 8, 13, msg, offset + 2 * s[j++]);
            G2b(2, 7, 8, 13, msg, offset + 2 * s[j++]);
            G1b(3, 4, 9, 14, msg, offset + 2 * s[j++]);
            G2b(3, 4, 9, 14, msg, offset + 2 * s[j++]);
        }
        this.v0l ^= BBUF[0] ^ BBUF[16];
        this.v0h ^= BBUF[1] ^ BBUF[17];
        this.v1l ^= BBUF[2] ^ BBUF[18];
        this.v1h ^= BBUF[3] ^ BBUF[19];
        this.v2l ^= BBUF[4] ^ BBUF[20];
        this.v2h ^= BBUF[5] ^ BBUF[21];
        this.v3l ^= BBUF[6] ^ BBUF[22];
        this.v3h ^= BBUF[7] ^ BBUF[23];
        this.v4l ^= BBUF[8] ^ BBUF[24];
        this.v4h ^= BBUF[9] ^ BBUF[25];
        this.v5l ^= BBUF[10] ^ BBUF[26];
        this.v5h ^= BBUF[11] ^ BBUF[27];
        this.v6l ^= BBUF[12] ^ BBUF[28];
        this.v6h ^= BBUF[13] ^ BBUF[29];
        this.v7l ^= BBUF[14] ^ BBUF[30];
        this.v7h ^= BBUF[15] ^ BBUF[31];
        clean(BBUF);
    }
    destroy() {
        this.destroyed = true;
        clean(this.buffer32);
        this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    }
}
const blake2b = createOptHasher((opts)=>new BLAKE2b(opts));
function compress(s, offset, msg, rounds, v0, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, v13, v14, v15) {
    let j = 0;
    for(let i = 0; i < rounds; i++){
        ({ a: v0, b: v4, c: v8, d: v12 } = G1s(v0, v4, v8, v12, msg[offset + s[j++]]));
        ({ a: v0, b: v4, c: v8, d: v12 } = G2s(v0, v4, v8, v12, msg[offset + s[j++]]));
        ({ a: v1, b: v5, c: v9, d: v13 } = G1s(v1, v5, v9, v13, msg[offset + s[j++]]));
        ({ a: v1, b: v5, c: v9, d: v13 } = G2s(v1, v5, v9, v13, msg[offset + s[j++]]));
        ({ a: v2, b: v6, c: v10, d: v14 } = G1s(v2, v6, v10, v14, msg[offset + s[j++]]));
        ({ a: v2, b: v6, c: v10, d: v14 } = G2s(v2, v6, v10, v14, msg[offset + s[j++]]));
        ({ a: v3, b: v7, c: v11, d: v15 } = G1s(v3, v7, v11, v15, msg[offset + s[j++]]));
        ({ a: v3, b: v7, c: v11, d: v15 } = G2s(v3, v7, v11, v15, msg[offset + s[j++]]));
        ({ a: v0, b: v5, c: v10, d: v15 } = G1s(v0, v5, v10, v15, msg[offset + s[j++]]));
        ({ a: v0, b: v5, c: v10, d: v15 } = G2s(v0, v5, v10, v15, msg[offset + s[j++]]));
        ({ a: v1, b: v6, c: v11, d: v12 } = G1s(v1, v6, v11, v12, msg[offset + s[j++]]));
        ({ a: v1, b: v6, c: v11, d: v12 } = G2s(v1, v6, v11, v12, msg[offset + s[j++]]));
        ({ a: v2, b: v7, c: v8, d: v13 } = G1s(v2, v7, v8, v13, msg[offset + s[j++]]));
        ({ a: v2, b: v7, c: v8, d: v13 } = G2s(v2, v7, v8, v13, msg[offset + s[j++]]));
        ({ a: v3, b: v4, c: v9, d: v14 } = G1s(v3, v4, v9, v14, msg[offset + s[j++]]));
        ({ a: v3, b: v4, c: v9, d: v14 } = G2s(v3, v4, v9, v14, msg[offset + s[j++]]));
    }
    return {
        v0,
        v1,
        v2,
        v3,
        v4,
        v5,
        v6,
        v7,
        v8,
        v9,
        v10,
        v11,
        v12,
        v13,
        v14,
        v15
    };
}
const B2S_IV = SHA256_IV;
class BLAKE2s extends BLAKE2 {
    v0 = B2S_IV[0] | 0;
    v1 = B2S_IV[1] | 0;
    v2 = B2S_IV[2] | 0;
    v3 = B2S_IV[3] | 0;
    v4 = B2S_IV[4] | 0;
    v5 = B2S_IV[5] | 0;
    v6 = B2S_IV[6] | 0;
    v7 = B2S_IV[7] | 0;
    constructor(opts = {}){
        const olen = opts.dkLen === undefined ? 32 : opts.dkLen;
        super(64, olen);
        checkBlake2Opts(olen, opts, 32, 8, 8);
        let { key, personalization, salt } = opts;
        let keyLength = 0;
        if (key !== undefined) {
            key = toBytes(key);
            keyLength = key.length;
        }
        this.v0 ^= this.outputLen | keyLength << 8 | 0x01 << 16 | 0x01 << 24;
        if (salt !== undefined) {
            salt = toBytes(salt);
            const slt = u32(salt);
            this.v4 ^= swap8IfBE(slt[0]);
            this.v5 ^= swap8IfBE(slt[1]);
        }
        if (personalization !== undefined) {
            personalization = toBytes(personalization);
            const pers = u32(personalization);
            this.v6 ^= swap8IfBE(pers[0]);
            this.v7 ^= swap8IfBE(pers[1]);
        }
        if (key !== undefined) {
            abytes(key);
            const tmp = new Uint8Array(this.blockLen);
            tmp.set(key);
            this.update(tmp);
        }
    }
    get() {
        const { v0, v1, v2, v3, v4, v5, v6, v7 } = this;
        return [
            v0,
            v1,
            v2,
            v3,
            v4,
            v5,
            v6,
            v7
        ];
    }
    set(v0, v1, v2, v3, v4, v5, v6, v7) {
        this.v0 = v0 | 0;
        this.v1 = v1 | 0;
        this.v2 = v2 | 0;
        this.v3 = v3 | 0;
        this.v4 = v4 | 0;
        this.v5 = v5 | 0;
        this.v6 = v6 | 0;
        this.v7 = v7 | 0;
    }
    compress(msg, offset, isLast) {
        const { h, l } = u64.fromBig(BigInt(this.length));
        const { v0, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, v13, v14, v15 } = compress(BSIGMA, offset, msg, 10, this.v0, this.v1, this.v2, this.v3, this.v4, this.v5, this.v6, this.v7, B2S_IV[0], B2S_IV[1], B2S_IV[2], B2S_IV[3], l ^ B2S_IV[4], h ^ B2S_IV[5], isLast ? ~B2S_IV[6] : B2S_IV[6], B2S_IV[7]);
        this.v0 ^= v0 ^ v8;
        this.v1 ^= v1 ^ v9;
        this.v2 ^= v2 ^ v10;
        this.v3 ^= v3 ^ v11;
        this.v4 ^= v4 ^ v12;
        this.v5 ^= v5 ^ v13;
        this.v6 ^= v6 ^ v14;
        this.v7 ^= v7 ^ v15;
    }
    destroy() {
        this.destroyed = true;
        clean(this.buffer32);
        this.set(0, 0, 0, 0, 0, 0, 0, 0);
    }
}
const blake2s = createOptHasher((opts)=>new BLAKE2s(opts));

return {BLAKE2,BLAKE2b,blake2b,compress,BLAKE2s,blake2s};
})();
modules.argon2 = (() => {
const { add3H, add3L, rotr32H, rotr32L, rotrBH, rotrBL, rotrSH, rotrSL } = modules._u64;
const { blake2b } = modules.blake2;
const { abytes, clean, kdfInputToBytes, nextTick, u32, u8 } = modules.utils;
const AT = {
    Argond2d: 0,
    Argon2i: 1,
    Argon2id: 2
};
const ARGON2_SYNC_POINTS = 4;
const abytesOrZero = (buf)=>{
    if (buf === undefined) return Uint8Array.of();
    return kdfInputToBytes(buf);
};
function mul(a, b) {
    const aL = a & 0xffff;
    const aH = a >>> 16;
    const bL = b & 0xffff;
    const bH = b >>> 16;
    const ll = Math.imul(aL, bL);
    const hl = Math.imul(aH, bL);
    const lh = Math.imul(aL, bH);
    const hh = Math.imul(aH, bH);
    const carry = (ll >>> 16) + (hl & 0xffff) + lh;
    const high = hh + (hl >>> 16) + (carry >>> 16) | 0;
    const low = carry << 16 | ll & 0xffff;
    return {
        h: high,
        l: low
    };
}
function mul2(a, b) {
    const { h, l } = mul(a, b);
    return {
        h: (h << 1 | l >>> 31) & 0xffff_ffff,
        l: l << 1 & 0xffff_ffff
    };
}
function blamka(Ah, Al, Bh, Bl) {
    const { h: Ch, l: Cl } = mul2(Al, Bl);
    const Rll = add3L(Al, Bl, Cl);
    return {
        h: add3H(Rll, Ah, Bh, Ch),
        l: Rll | 0
    };
}
const A2_BUF = new Uint32Array(256);
function G(a, b, c, d) {
    let Al = A2_BUF[2 * a], Ah = A2_BUF[2 * a + 1];
    let Bl = A2_BUF[2 * b], Bh = A2_BUF[2 * b + 1];
    let Cl = A2_BUF[2 * c], Ch = A2_BUF[2 * c + 1];
    let Dl = A2_BUF[2 * d], Dh = A2_BUF[2 * d + 1];
    ({ h: Ah, l: Al } = blamka(Ah, Al, Bh, Bl));
    ({ Dh, Dl } = {
        Dh: Dh ^ Ah,
        Dl: Dl ^ Al
    });
    ({ Dh, Dl } = {
        Dh: rotr32H(Dh, Dl),
        Dl: rotr32L(Dh, Dl)
    });
    ({ h: Ch, l: Cl } = blamka(Ch, Cl, Dh, Dl));
    ({ Bh, Bl } = {
        Bh: Bh ^ Ch,
        Bl: Bl ^ Cl
    });
    ({ Bh, Bl } = {
        Bh: rotrSH(Bh, Bl, 24),
        Bl: rotrSL(Bh, Bl, 24)
    });
    ({ h: Ah, l: Al } = blamka(Ah, Al, Bh, Bl));
    ({ Dh, Dl } = {
        Dh: Dh ^ Ah,
        Dl: Dl ^ Al
    });
    ({ Dh, Dl } = {
        Dh: rotrSH(Dh, Dl, 16),
        Dl: rotrSL(Dh, Dl, 16)
    });
    ({ h: Ch, l: Cl } = blamka(Ch, Cl, Dh, Dl));
    ({ Bh, Bl } = {
        Bh: Bh ^ Ch,
        Bl: Bl ^ Cl
    });
    ({ Bh, Bl } = {
        Bh: rotrBH(Bh, Bl, 63),
        Bl: rotrBL(Bh, Bl, 63)
    });
    A2_BUF[2 * a] = Al, A2_BUF[2 * a + 1] = Ah;
    A2_BUF[2 * b] = Bl, A2_BUF[2 * b + 1] = Bh;
    A2_BUF[2 * c] = Cl, A2_BUF[2 * c + 1] = Ch;
    A2_BUF[2 * d] = Dl, A2_BUF[2 * d + 1] = Dh;
}
function P(v00, v01, v02, v03, v04, v05, v06, v07, v08, v09, v10, v11, v12, v13, v14, v15) {
    G(v00, v04, v08, v12);
    G(v01, v05, v09, v13);
    G(v02, v06, v10, v14);
    G(v03, v07, v11, v15);
    G(v00, v05, v10, v15);
    G(v01, v06, v11, v12);
    G(v02, v07, v08, v13);
    G(v03, v04, v09, v14);
}
function block(x, xPos, yPos, outPos, needXor) {
    for(let i = 0; i < 256; i++)A2_BUF[i] = x[xPos + i] ^ x[yPos + i];
    for(let i = 0; i < 128; i += 16){
        P(i, i + 1, i + 2, i + 3, i + 4, i + 5, i + 6, i + 7, i + 8, i + 9, i + 10, i + 11, i + 12, i + 13, i + 14, i + 15);
    }
    for(let i = 0; i < 16; i += 2){
        P(i, i + 1, i + 16, i + 17, i + 32, i + 33, i + 48, i + 49, i + 64, i + 65, i + 80, i + 81, i + 96, i + 97, i + 112, i + 113);
    }
    if (needXor) for(let i = 0; i < 256; i++)x[outPos + i] ^= A2_BUF[i] ^ x[xPos + i] ^ x[yPos + i];
    else for(let i = 0; i < 256; i++)x[outPos + i] = A2_BUF[i] ^ x[xPos + i] ^ x[yPos + i];
    clean(A2_BUF);
}
function Hp(A, dkLen) {
    const A8 = u8(A);
    const T = new Uint32Array(1);
    const T8 = u8(T);
    T[0] = dkLen;
    if (dkLen <= 64) return blake2b.create({
        dkLen
    }).update(T8).update(A8).digest();
    const out = new Uint8Array(dkLen);
    let V = blake2b.create({}).update(T8).update(A8).digest();
    let pos = 0;
    out.set(V.subarray(0, 32));
    pos += 32;
    for(; dkLen - pos > 64; pos += 32){
        const Vh = blake2b.create({}).update(V);
        Vh.digestInto(V);
        Vh.destroy();
        out.set(V.subarray(0, 32), pos);
    }
    out.set(blake2b(V, {
        dkLen: dkLen - pos
    }), pos);
    clean(V, T);
    return u32(out);
}
function indexAlpha(r, s, laneLen, segmentLen, index, randL, sameLane = false) {
    let area;
    if (r === 0) {
        if (s === 0) area = index - 1;
        else if (sameLane) area = s * segmentLen + index - 1;
        else area = s * segmentLen + (index == 0 ? -1 : 0);
    } else if (sameLane) area = laneLen - segmentLen + index - 1;
    else area = laneLen - segmentLen + (index == 0 ? -1 : 0);
    const startPos = r !== 0 && s !== ARGON2_SYNC_POINTS - 1 ? (s + 1) * segmentLen : 0;
    const rel = area - 1 - mul(area, mul(randL, randL).h).h;
    return (startPos + rel) % laneLen;
}
const maxUint32 = Math.pow(2, 32);
function isU32(num) {
    return Number.isSafeInteger(num) && num >= 0 && num < maxUint32;
}
function argon2Opts(opts) {
    const merged = {
        version: 0x13,
        dkLen: 32,
        maxmem: maxUint32 - 1,
        asyncTick: 10
    };
    for (let [k, v] of Object.entries(opts))if (v != null) merged[k] = v;
    const { dkLen, p, m, t, version, onProgress } = merged;
    if (!isU32(dkLen) || dkLen < 4) throw new Error('dkLen should be at least 4 bytes');
    if (!isU32(p) || p < 1 || p >= Math.pow(2, 24)) throw new Error('p should be 1 <= p < 2^24');
    if (!isU32(m)) throw new Error('m should be 0 <= m < 2^32');
    if (!isU32(t) || t < 1) throw new Error('t (iterations) should be 1 <= t < 2^32');
    if (onProgress !== undefined && typeof onProgress !== 'function') throw new Error('progressCb should be function');
    if (!isU32(m) || m < 8 * p) throw new Error('memory should be at least 8*p bytes');
    if (version !== 0x10 && version !== 0x13) throw new Error('unknown version=' + version);
    return merged;
}
function argon2Init(password, salt, type, opts) {
    password = kdfInputToBytes(password);
    salt = kdfInputToBytes(salt);
    abytes(password);
    abytes(salt);
    if (!isU32(password.length)) throw new Error('password should be less than 4 GB');
    if (!isU32(salt.length) || salt.length < 8) throw new Error('salt should be at least 8 bytes and less than 4 GB');
    if (!Object.values(AT).includes(type)) throw new Error('invalid type');
    let { p, dkLen, m, t, version, key, personalization, maxmem, onProgress, asyncTick } = argon2Opts(opts);
    key = abytesOrZero(key);
    personalization = abytesOrZero(personalization);
    const h = blake2b.create({});
    const BUF = new Uint32Array(1);
    const BUF8 = u8(BUF);
    for (let item of [
        p,
        dkLen,
        m,
        t,
        version,
        type
    ]){
        BUF[0] = item;
        h.update(BUF8);
    }
    for (let i of [
        password,
        salt,
        key,
        personalization
    ]){
        BUF[0] = i.length;
        h.update(BUF8).update(i);
    }
    const H0 = new Uint32Array(18);
    const H0_8 = u8(H0);
    h.digestInto(H0_8);
    const lanes = p;
    const mP = 4 * p * Math.floor(m / (ARGON2_SYNC_POINTS * p));
    const laneLen = Math.floor(mP / p);
    const segmentLen = Math.floor(laneLen / ARGON2_SYNC_POINTS);
    const memUsed = mP * 256;
    if (!isU32(maxmem) || memUsed > maxmem) throw new Error('mem should be less than 2**32, got: maxmem=' + maxmem + ', memused=' + memUsed);
    const B = new Uint32Array(memUsed);
    for(let l = 0; l < p; l++){
        const i = 256 * laneLen * l;
        H0[17] = l;
        H0[16] = 0;
        B.set(Hp(H0, 1024), i);
        H0[16] = 1;
        B.set(Hp(H0, 1024), i + 256);
    }
    let perBlock = ()=>{};
    if (onProgress) {
        const totalBlock = t * ARGON2_SYNC_POINTS * p * segmentLen;
        const callbackPer = Math.max(Math.floor(totalBlock / 10000), 1);
        let blockCnt = 0;
        perBlock = ()=>{
            blockCnt++;
            if (onProgress && (!(blockCnt % callbackPer) || blockCnt === totalBlock)) onProgress(blockCnt / totalBlock);
        };
    }
    clean(BUF, H0);
    return {
        type,
        mP,
        p,
        t,
        version,
        B,
        laneLen,
        lanes,
        segmentLen,
        dkLen,
        perBlock,
        asyncTick
    };
}
function argon2Output(B, p, laneLen, dkLen) {
    const B_final = new Uint32Array(256);
    for(let l = 0; l < p; l++)for(let j = 0; j < 256; j++)B_final[j] ^= B[256 * (laneLen * l + laneLen - 1) + j];
    const res = u8(Hp(B_final, dkLen));
    clean(B_final);
    return res;
}
function processBlock(B, address, l, r, s, index, laneLen, segmentLen, lanes, offset, prev, dataIndependent, needXor) {
    if (offset % laneLen) prev = offset - 1;
    let randL, randH;
    if (dataIndependent) {
        let i128 = index % 128;
        if (i128 === 0) {
            address[256 + 12]++;
            block(address, 256, 2 * 256, 0, false);
            block(address, 0, 2 * 256, 0, false);
        }
        randL = address[2 * i128];
        randH = address[2 * i128 + 1];
    } else {
        const T = 256 * prev;
        randL = B[T];
        randH = B[T + 1];
    }
    const refLane = r === 0 && s === 0 ? l : randH % lanes;
    const refPos = indexAlpha(r, s, laneLen, segmentLen, index, randL, refLane == l);
    const refBlock = laneLen * refLane + refPos;
    block(B, 256 * prev, 256 * refBlock, offset * 256, needXor);
}
function argon2(type, password, salt, opts) {
    const { mP, p, t, version, B, laneLen, lanes, segmentLen, dkLen, perBlock } = argon2Init(password, salt, type, opts);
    const address = new Uint32Array(3 * 256);
    address[256 + 6] = mP;
    address[256 + 8] = t;
    address[256 + 10] = type;
    for(let r = 0; r < t; r++){
        const needXor = r !== 0 && version === 0x13;
        address[256 + 0] = r;
        for(let s = 0; s < ARGON2_SYNC_POINTS; s++){
            address[256 + 4] = s;
            const dataIndependent = type == AT.Argon2i || type == AT.Argon2id && r === 0 && s < 2;
            for(let l = 0; l < p; l++){
                address[256 + 2] = l;
                address[256 + 12] = 0;
                let startPos = 0;
                if (r === 0 && s === 0) {
                    startPos = 2;
                    if (dataIndependent) {
                        address[256 + 12]++;
                        block(address, 256, 2 * 256, 0, false);
                        block(address, 0, 2 * 256, 0, false);
                    }
                }
                let offset = l * laneLen + s * segmentLen + startPos;
                let prev = offset % laneLen ? offset - 1 : offset + laneLen - 1;
                for(let index = startPos; index < segmentLen; index++, offset++, prev++){
                    perBlock();
                    processBlock(B, address, l, r, s, index, laneLen, segmentLen, lanes, offset, prev, dataIndependent, needXor);
                }
            }
        }
    }
    clean(address);
    return argon2Output(B, p, laneLen, dkLen);
}
const argon2d = (password, salt, opts)=>argon2(AT.Argond2d, password, salt, opts);
const argon2i = (password, salt, opts)=>argon2(AT.Argon2i, password, salt, opts);
const argon2id = (password, salt, opts)=>argon2(AT.Argon2id, password, salt, opts);
async function argon2Async(type, password, salt, opts) {
    const { mP, p, t, version, B, laneLen, lanes, segmentLen, dkLen, perBlock, asyncTick } = argon2Init(password, salt, type, opts);
    const address = new Uint32Array(3 * 256);
    address[256 + 6] = mP;
    address[256 + 8] = t;
    address[256 + 10] = type;
    let ts = Date.now();
    for(let r = 0; r < t; r++){
        const needXor = r !== 0 && version === 0x13;
        address[256 + 0] = r;
        for(let s = 0; s < ARGON2_SYNC_POINTS; s++){
            address[256 + 4] = s;
            const dataIndependent = type == AT.Argon2i || type == AT.Argon2id && r === 0 && s < 2;
            for(let l = 0; l < p; l++){
                address[256 + 2] = l;
                address[256 + 12] = 0;
                let startPos = 0;
                if (r === 0 && s === 0) {
                    startPos = 2;
                    if (dataIndependent) {
                        address[256 + 12]++;
                        block(address, 256, 2 * 256, 0, false);
                        block(address, 0, 2 * 256, 0, false);
                    }
                }
                let offset = l * laneLen + s * segmentLen + startPos;
                let prev = offset % laneLen ? offset - 1 : offset + laneLen - 1;
                for(let index = startPos; index < segmentLen; index++, offset++, prev++){
                    perBlock();
                    processBlock(B, address, l, r, s, index, laneLen, segmentLen, lanes, offset, prev, dataIndependent, needXor);
                    const diff = Date.now() - ts;
                    if (!(diff >= 0 && diff < asyncTick)) {
                        await nextTick();
                        ts += diff;
                    }
                }
            }
        }
    }
    clean(address);
    return argon2Output(B, p, laneLen, dkLen);
}
const argon2dAsync = (password, salt, opts)=>argon2Async(AT.Argond2d, password, salt, opts);
const argon2iAsync = (password, salt, opts)=>argon2Async(AT.Argon2i, password, salt, opts);
const argon2idAsync = (password, salt, opts)=>argon2Async(AT.Argon2id, password, salt, opts);

return {argon2d,argon2i,argon2id,argon2dAsync,argon2iAsync,argon2idAsync};
})();
return modules.argon2.argon2id;
})();

const common = new Set([
  'passwordpassword', '123456789012345', 'qwertyuiopasdfgh', 'adminadminadmin',
  'парольпарольпароль', 'dit-admin-password', 'administrator123'
]);

function passwordProblem(password) {
  if (typeof password !== 'string') return 'Проверьте пароль.';
  if (password.length < 15) return 'Пароль должен быть не короче 15 символов.';
  if (password.length > 256) return 'Пароль должен быть не длиннее 256 символов.';
  if (common.has(password.toLowerCase())) return 'Этот пароль слишком распространён.';
  return '';
}


function passwordHex(value) {
  return Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
}
function passwordDigest(password, salt) {
  return nobleArgon2id(new TextEncoder().encode(password), salt, {t: 3, m: 65536, p: 1, dkLen: 32});
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return 'argon2id$' + passwordHex(salt) + '$' + passwordHex(passwordDigest(password, salt));
}
async function verifyPassword(password, stored) {
  const match = typeof stored === 'string' && /^argon2id\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(stored);
  if (!match) return false;
  const decode = hex => Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16));
  const candidate = passwordDigest(password, decode(match[1]));
  const expected = decode(match[2]);
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(candidate, expected);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= candidate[i] ^ expected[i];
  return difference === 0;
}


const pagesOrigin = "https://denisdarenskikh.github.io";
function allowedOrigin(origin, url) {
  if (!origin) return true;
  return origin === url.origin || origin === pagesOrigin;
}
const maxPayloadBytes = 96 * 1024;
const maxEvidence = 1000;

const caseSources = new Set([
  "manual", "school", "library", "archive-ws-01", "archive-ws-02",
  "archive-dr-03", "archive-dr-04", "archive-el-05", "archive-el-06",
  "archive-ht-07", "archive-ht-08", "archive-ht-09",
]);
const resources = new Set([
  "Теплоснабжение", "Электроснабжение", "Водоснабжение", "Водоотведение", "Газоснабжение", "Другой ресурс",
]);
const workflows = new Set([null, "Вернуть в РСО", "Направить в проектный офис", "Отклонена", "Завершена"]);
const documents = new Set([null, "Заключение", "Уведомление", "Решение об отклонении"]);
const outcomes = new Set([null, "Установлено соответствие КСИО", "Установлено несоответствие КСИО", "Не определено"]);
const borders = new Set([null, "Входит в границы КСИО", "Не входит в границы КСИО", "Не определено"]);
const catalogs = new Set([null, "v8-original", "previous", "updated"]);
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const cadastral = /^(?:\d{2}:\d{2}:\d{5,9}:\d{1,12}|\d{11,24})$/;
const fields = [
  "schema", "source", "resource", "phase", "localNumber", "registeredAt", "completedAt",
  "workflow", "document", "documentDate", "outcome", "border", "catalog", "evidence", "caseNumber", "documentNumber",
];

class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function exactKeys(object, keys) {
  return object !== null && typeof object === "object" && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function isTimestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function isDocumentDate(value) {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return false;
  const [day, month, year] = value.split(".");
  return isTimestamp(year + "-" + month + "-" + day + "T00:00:00.000Z");
}

function checkedPayload(body) {
  const validRevision = Number.isSafeInteger(body?.revision) && body.revision > 0;
  if (!exactKeys(body, ["revision", "check"]) || !validRevision) {
    throw new ApiError(400, "Недопустимый формат версии проверки.");
  }
  const value = body.check;
  const identifier = (field, format) => field === null || (typeof field === "string" && format.test(field));
  if (!exactKeys(value, fields) || value.schema !== "dgp-check/v1" || !caseSources.has(value.source)
      || !identifier(value.caseNumber, /^\d{4}\/\d{6,10}$/) || !identifier(value.documentNumber, /^Z \d{4}\/\d{6,10}$/)
      || !resources.has(value.resource) || !Number.isInteger(value.phase) || value.phase < -1 || value.phase > 4
      || !Number.isSafeInteger(value.localNumber) || value.localNumber < 1 || !isTimestamp(value.registeredAt)
      || (value.completedAt !== null && !isTimestamp(value.completedAt)) || !isDocumentDate(value.documentDate)
      || !workflows.has(value.workflow) || !documents.has(value.document) || !outcomes.has(value.outcome)
      || !borders.has(value.border) || !catalogs.has(value.catalog) || !Array.isArray(value.evidence)) {
    throw new ApiError(400, "Поля записи не соответствуют формату архива.");
  }
  if (value.evidence.length > maxEvidence) throw new ApiError(413, "Одна проверка может содержать до 1000 кадастровых номеров.");
  const matchFlag = flag => flag === null || typeof flag === "boolean";
  const evidence = value.evidence.map(item => {
    if (!exactKeys(item, ["cad", "ksio", "parcel"])
        || !(item.cad === null || (typeof item.cad === "string" && cadastral.test(item.cad)))
        || !matchFlag(item.ksio) || !matchFlag(item.parcel)) {
      throw new ApiError(400, "Недопустимые поля кадастровой сверки.");
    }
    return {cad: item.cad, ksio: item.ksio, parcel: item.parcel};
  });
  const clean = Object.fromEntries(fields.map(key => [key, key === "evidence" ? evidence : value[key]]));
  return {revision: body.revision, payload: JSON.stringify(clean)};
}

async function parseBody(request, byteLimit=maxPayloadBytes) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "Требуется JSON.");
  }
  if (Number(request.headers.get("Content-Length")) > byteLimit) throw new ApiError(413, "Запись слишком велика.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Отсутствует запись проверки.");
  let bytes = 0;
  let content = "";
  const decoder = new TextDecoder("utf-8", {fatal: true});
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > byteLimit) {
        await reader.cancel();
        throw new ApiError(413, "Запись слишком велика.");
      }
      content += decoder.decode(value, {stream: true});
    }
    return JSON.parse(content + decoder.decode());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Не удалось прочитать JSON.");
  } finally {
    reader.releaseLock();
  }
}

async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

function publicRow(row) {
  return {
    id: row.id, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at,
    check: JSON.parse(row.payload),
  };
}

function encodeCursor(row) {
  return btoa(row.created_at + "|" + row.id).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeCursor(cursor) {
  if (!/^[\w-]{10,100}$/.test(cursor)) throw new ApiError(400, "Недопустимая страница архива.");
  try {
    const parts = atob(cursor.replace(/-/g, "+").replace(/_/g, "/")).split("|");
    if (parts.length === 2 && isTimestamp(parts[0]) && uuidV4.test(parts[1])) return parts;
  } catch { /* Invalid cursor syntax. */ }
  throw new ApiError(400, "Недопустимая страница архива.");
}

const selectPublic = "SELECT id, revision, created_at, updated_at, payload FROM dgp_checks";

async function listChecks(db, params) {
  const size = params.get("limit") ?? "30";
  if (!/^\d{1,2}$/.test(size) || Number(size) < 1 || Number(size) > 50) throw new ApiError(400, "Размер страницы — от 1 до 50.");
  const limit = Number(size);
  const cursor = params.get("cursor");
  const order = " ORDER BY created_at DESC, id DESC LIMIT ?";
  const statement = cursor === null
    ? db.prepare(selectPublic + order).bind(limit + 1)
    : db.prepare(selectPublic + " WHERE (created_at, id) < (?, ?)" + order).bind(...decodeCursor(cursor), limit + 1);
  const {results} = await statement.all();
  const rows = results.slice(0, limit);
  return {items: rows.map(publicRow), nextCursor: results.length > limit ? encodeCursor(rows.at(-1)) : null};
}

function send(body, status, origin) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", Vary: "Origin",
  });
  if (origin && origin !== pagesOrigin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  } else if (origin === pagesOrigin) {
    headers.set("Access-Control-Allow-Origin", pagesOrigin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  if (status === 429) headers.set("Retry-After", "300");
  return new Response(body == null ? null : JSON.stringify(body), {status, headers});
}

const staffAdmin = 'Администратор';
const staffOwnerName = 'Администратор системы';
const previousStaffOwnerName = 'Администратор проекта';
const staffStateOperator = 'Старший оператор';
const staffRoleSet = new Set([staffAdmin,'Оператор',staffStateOperator,'Наблюдатель']);
const staffWriter = role => role==='Оператор'||role===staffStateOperator||role===staffAdmin;
const validEmail = /^[^\s@]{1,120}@[^\s@.]+(?:\.[^\s@.]+)+$/u;
const staffKey = name => name.trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru-RU').normalize('NFC');
const staffDb = env => typeof env.DB.withSession === 'function' ? env.DB.withSession('first-primary') : env.DB;
const roleAccounts = new Map([
  ['dit-admin', {role:staffAdmin, secret:'DGP_ADMIN_PASSWORD'}],
  ['operator', {role:'Оператор', secret:'DGP_OPERATOR_PASSWORD'}],
  ['operator-2', {role:'Оператор', secret:'DGP_OPERATOR_2_PASSWORD'}],
  ['observer', {role:'Наблюдатель', secret:'DGP_OBSERVER_PASSWORD'}]
]);
function roleIdentity(login, employee) {
  const account=roleAccounts.get(login);
  if (!account || !employee) return null;
  if (employee.role===account.role) {
    const role=employee.role==='Оператор' && employee.manage_state ? staffStateOperator : employee.role;
    return {login,name:employee.name,role};
  }
  if(login==='operator-2' && employee.role==='Наблюдатель')return {login,name:employee.name,role:employee.role};
  // The shared operator credential retains its own permissions when the employee changes role.
  return login==='operator'?{login,name:'Оператор · общий вход',role:account.role}:null;
}
function staffSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
}
function staffAuthToken(request) {
  return /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1] || null;
}
const staffReadyByDatabase=new WeakMap();
async function prepareStaffDirectory(env,db) {
  let ready=staffReadyByDatabase.get(env.DB);
  if (!ready) {
    ready=initializeStaffDirectory(db, env);
    staffReadyByDatabase.set(env.DB,ready);
    ready.catch(()=>staffReadyByDatabase.delete(env.DB));
  }
  await ready;
}
async function applyStaffInitialization(db,version,statements) {
  const initialized=()=>db.prepare('SELECT version FROM dgp_staff_initializations WHERE version=?').bind(version).first();
  if (await initialized()) return;
  try {
    // Both the version marker and the directory changes commit in the same D1 transaction.
    await db.batch([db.prepare('INSERT INTO dgp_staff_initializations(version) VALUES(?)').bind(version),...statements]);
  } catch (error) {
    if (!(await initialized())) throw error;
  }
}
async function initializeStaffDirectory(db, env) {
  const password = env?.DGP_ADMIN_PASSWORD;
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(503, 'Пароль администратора не задан или не проходит правила.');
  if (await db.prepare('SELECT version FROM dgp_staff_initializations WHERE version=?').bind(1).first()) return;
  const passwordHash = await hashPassword(password);
  await applyStaffInitialization(db,1,[
    db.prepare(`INSERT INTO dgp_staff_roles(name_key,name,role,owner,role_login,password_hash)
      VALUES(?,?,?,?,?,?) ON CONFLICT(name_key) DO NOTHING`)
      .bind(staffKey(staffOwnerName), staffOwnerName, staffAdmin, 1, 'dit-admin', passwordHash),
    db.prepare(`INSERT INTO dgp_staff_names(name_key,employee_id,label) VALUES(?,?,?)
      ON CONFLICT(name_key) DO NOTHING`)
      .bind(staffKey(staffOwnerName), staffKey(staffOwnerName), staffOwnerName)
  ]);
}
async function staffSession(request, env) {
  const token=staffAuthToken(request);
  if (!token) throw new ApiError(401,'Введите логин и пароль для входа в ИС ИЦМ.');
  const db=staffDb(env);
  await prepareStaffDirectory(env,db);
  const row=await db.prepare(`SELECT s.name, s.role, s.manage_state, s.role_login AS login
    FROM dgp_staff_logins a JOIN dgp_staff_roles s ON a.subject=('user/v1/' || s.name_key)
    WHERE a.digest=? AND a.purpose='session' AND a.expires>?`).bind(await hash(token), Date.now()).first();
  if (!row?.login) throw new ApiError(401,'Сеанс истёк. Войдите снова.');
  const role=row.role==='Оператор' && row.manage_state ? staffStateOperator : row.role;
  return {login:row.login,name:row.name,role};
}
async function requireCatalogAdmin(request, env) {
  const who=await staffSession(request,env);
  if (who.role!==staffAdmin) throw new ApiError(403,'Для этого действия нужна роль «Администратор».');
  return who;
}
async function requireMaterialEditor(request, env) {
  const who=await staffSession(request,env);
  if (who.role!==staffAdmin && who.role!==staffStateOperator)
    throw new ApiError(403,'Изменять комплект материалов КСИО может администратор или старший оператор.');
  return who;
}
async function staffBody(request) {
  const parsed=await parseBody(request,8192);
  if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw new ApiError(400,'Некорректные данные.');
  return parsed;
}
async function staffLogin(request, env, db) {
  const {login,password}=await staffBody(request);
  if (typeof login!=='string'||login.length>90||typeof password!=='string'||!password||password.length>256)
    throw new ApiError(401,'Неверный логин или пароль.');
  const now=Date.now(), interval=5*60*1000, bucket=Math.floor(now/interval);
  const network=await hash('staff-login/'+bucket+'/'+(request.headers.get('CF-Connecting-IP')||request.headers.get('X-Forwarded-For')||'unknown'));
  const [,limit]=await db.batch([
    db.prepare('DELETE FROM dgp_login_attempts WHERE expires<=?').bind(now),
    db.prepare(`INSERT INTO dgp_login_attempts(network_bucket,expires,attempts) VALUES(?,?,1)
      ON CONFLICT(network_bucket) DO UPDATE SET attempts=MIN(dgp_login_attempts.attempts+1,31) RETURNING attempts`)
      .bind(network,(bucket+1)*interval)
  ]);
  if (limit.results[0].attempts>30) throw new ApiError(429,'Слишком много попыток входа. Повторите через пять минут.');
  const id=login.trim().toLowerCase();
  await prepareStaffDirectory(env,db);
  const row=await db.prepare('SELECT name_key,name,role,manage_state,role_login,password_hash FROM dgp_staff_roles WHERE lower(role_login)=?').bind(id).first();
  const match=row ? await verifyPassword(password, row.password_hash) : false;
  if (!match) throw new ApiError(401,'Неверный логин или пароль.');
  const role=row.role==='Оператор' && row.manage_state ? staffStateOperator : row.role;
  const who={login:row.role_login,name:row.name,role};
  const token=staffSecret(), expires=now+8*60*60*1000;
  await db.batch([
    db.prepare('UPDATE dgp_login_attempts SET attempts=MAX(0,attempts-1) WHERE network_bucket=?').bind(network),
    db.prepare('DELETE FROM dgp_staff_logins WHERE expires<=?').bind(now),
    db.prepare("INSERT INTO dgp_staff_logins(digest,subject,purpose,expires) VALUES(?,?,'session',?)")
      .bind(await hash(token),'user/v1/'+row.name_key,expires)
  ]);
  return {...who,token,expires};
}
async function staffPublic(db) {
  const result=await db.prepare(`SELECT r.name,r.role,r.manage_state,r.owner,r.version,r.replacement,r.role_login AS roleLogin,
    r.role_login IS NOT NULL AS linked,
    (SELECT json_group_array(n.label) FROM dgp_staff_names n
       WHERE n.employee_id=r.name_key AND n.label<>r.name) AS aliases
    FROM dgp_staff_roles r WHERE r.name_key<>'оператор реестра' OR r.role_login='operator' ORDER BY r.name_key`).all();
  return {staff:result.results.map(({aliases,manage_state,...entry})=>({...entry,
    role:manage_state?staffStateOperator:entry.role,previousNames:JSON.parse(aliases)}))};
}
function staffName(value) {
  return typeof value==='string'?value.trim().replace(/\s+/gu,' ').normalize('NFC'):'';
}
function validStaffName(name) {
  return name.length>=2&&name.length<=90&&/^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s.'’()\-]*$/u.test(name);
}
function validLogin(login) {
  return typeof login==='string' && /^[a-z0-9._-]{3,64}$/.test(login);
}
async function resolveStaffReplacement(db, current, key, value) {
  let replacement=staffName(value)||null;
  if (replacement && (!validStaffName(replacement)||staffKey(replacement)===key))
    throw new ApiError(400,'Выберите другого оператора для открытых дел.');
  if (replacement) {
    const next=await db.prepare(`SELECT r.name,r.role,r.name_key FROM dgp_staff_names n JOIN dgp_staff_roles r ON r.name_key=n.employee_id
      WHERE n.name_key=?`).bind(staffKey(replacement)).first();
    if (!next||next.name_key===current?.name_key||next.role!=='Оператор') throw new ApiError(400,'Выберите другого действующего оператора.');
    replacement=next.name;
  }
  return replacement;
}
async function transferOpenWork(db, current, replacement, onlyIfRoleMissing=false) {
  const recipient=await db.prepare('SELECT name_key,name FROM dgp_staff_roles WHERE name=?').bind(replacement).first();
  const labels=[...new Set([
    current.name,
    ...(await db.prepare('SELECT label FROM dgp_staff_names WHERE employee_id=?').bind(current.name_key).all()).results.map(row=>row.label)
  ])].filter(Boolean).sort((a,b)=>b.length-a.length);
  let snapshot='work_snapshot';
  const args=[recipient.name_key];
  for (const label of labels) {
    snapshot=`replace(${snapshot}, ?, ?)`;
    args.push(label, recipient.name);
  }
  args.push(current.name_key);
  const missing=onlyIfRoleMissing?' AND NOT EXISTS (SELECT 1 FROM dgp_staff_roles WHERE name_key=?)':'';
  if (onlyIfRoleMissing) args.push(current.name_key);
  return db.prepare(`UPDATE dgp_checks SET work_owner=?, work_snapshot=CASE
    WHEN work_snapshot IS NULL THEN work_snapshot
    ELSE ${snapshot} END
    WHERE work_open=1 AND work_owner=?${missing}`).bind(...args);
}
async function updateStaff(request, db) {
  const v=await staffBody(request), name=staffName(v.name), key=staffKey(name);
  const previous=staffName(v.previousName??v.originalName??v.name);
  const login=typeof v.login==='string'?v.login.trim().toLowerCase():'';
  const password=v.password===undefined?'':v.password;
  if (!validStaffName(name)||!validStaffName(previous)||!staffRoleSet.has(v.role)||
      !Number.isSafeInteger(v.expected)||v.expected<0)
    throw new ApiError(400,'Проверьте ФИО и роль.');
  const current=await db.prepare(`SELECT r.* FROM dgp_staff_names n
    JOIN dgp_staff_roles r ON r.name_key=n.employee_id WHERE n.name_key=?`).bind(staffKey(previous)).first();
  if ((current?.version||0)!==v.expected || (!current && staffKey(previous)!==key))
    throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  if (current?.owner && (name!==staffOwnerName||v.role!==staffAdmin))
    throw new ApiError(409,'Для учётной записи администратора системы закреплены имя и роль.');
  const nextLogin=login || current?.role_login || '';
  if (!validLogin(nextLogin)) throw new ApiError(400,'Проверьте логин сотрудника.');
  if (!current || password) {
    const problem=passwordProblem(password);
    if (problem) throw new ApiError(400, problem);
  }
  const taken=await db.prepare('SELECT name_key FROM dgp_staff_roles WHERE lower(role_login)=?').bind(nextLogin).first();
  if (taken && taken.name_key!==current?.name_key) throw new ApiError(409,'Этот логин уже занят.');
  const alias=await db.prepare('SELECT employee_id FROM dgp_staff_names WHERE name_key=?').bind(key).first();
  if (alias && alias.employee_id!==current?.name_key) throw new ApiError(409,'Такое ФИО уже используется в справочнике.');
  const replacement=await resolveStaffReplacement(db, current, key, v.replacement);
  const id=current?.name_key||key, contact=current?.contact_email||null;
  const privileged=v.role===staffStateOperator, baseRole=privileged?'Оператор':v.role;
  const passwordHash=password?await hashPassword(password):current?.password_hash;
  const save=current?db.prepare(`UPDATE dgp_staff_roles SET name=?,role=?,manage_state=?,contact_email=?,replacement=?,role_login=?,password_hash=?,version=version+1
    WHERE name_key=? AND version=?`).bind(name,baseRole,Number(privileged),contact,replacement,nextLogin,passwordHash,id,v.expected)
    :db.prepare('INSERT INTO dgp_staff_roles(name_key,name,role,manage_state,contact_email,replacement,role_login,password_hash) VALUES(?,?,?,?,?,?,?,?)')
      .bind(id,name,baseRole,Number(privileged),contact,replacement,nextLogin,passwordHash);
  try {
    const statements=[save,
      db.prepare(`INSERT INTO dgp_staff_names(name_key,employee_id,label) SELECT ?,?,? WHERE changes()=1
        ON CONFLICT(name_key) DO UPDATE SET label=excluded.label,
          employee_id=CASE WHEN dgp_staff_names.employee_id=excluded.employee_id THEN dgp_staff_names.employee_id ELSE NULL END`).bind(key,id,name)
    ];
    if (current && replacement && current.name!==replacement) {
      statements.push(await transferOpenWork(db, current, replacement));
    }
    const [changed]=await db.batch(statements);
    if (!changed.meta.changes) throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  } catch (error) {
    if (/логин/i.test(error.message) || /role_login/i.test(error.message)) throw new ApiError(409,'Этот логин уже занят.');
    if (/constraint/i.test(error.message)) throw new ApiError(409,'ФИО уже используется. Обновите справочник сотрудников.');
    throw error;
  }
  return staffPublic(db);
}
async function deleteStaff(request, db) {
  const v=await staffBody(request), name=staffName(v.name??v.previousName);
  if (!validStaffName(name)||!Number.isSafeInteger(v.expected)||v.expected<0)
    throw new ApiError(400,'Проверьте сотрудника.');
  const current=await db.prepare(`SELECT r.* FROM dgp_staff_names n
    JOIN dgp_staff_roles r ON r.name_key=n.employee_id WHERE n.name_key=?`).bind(staffKey(name)).first();
  if (!current) throw new ApiError(404,'Сотрудник не найден.');
  if (current.version!==v.expected) throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  const role=current.role==='Оператор' && current.manage_state ? staffStateOperator : current.role;
  if (current.owner || role===staffAdmin) throw new ApiError(409,'Сотрудника с ролью администратора удалить нельзя.');
  const open=await db.prepare('SELECT id FROM dgp_checks WHERE work_open=1 AND work_owner=? LIMIT 1').bind(current.name_key).first();
  const replacement=await resolveStaffReplacement(db, current, current.name_key, v.replacement);
  if (open && !replacement) throw new ApiError(400,'Передайте незавершённые дела другому сотруднику.');
  const statements=[
    db.prepare('DELETE FROM dgp_staff_roles WHERE name_key=? AND version=?').bind(current.name_key, v.expected)
  ];
  if (replacement && current.name!==replacement) statements.push(await transferOpenWork(db, current, replacement, true));
  statements.push(
    db.prepare('DELETE FROM dgp_staff_logins WHERE subject=? AND NOT EXISTS (SELECT 1 FROM dgp_staff_roles WHERE name_key=?)')
      .bind('user/v1/'+current.name_key, current.name_key),
    db.prepare('DELETE FROM dgp_staff_names WHERE employee_id=? AND NOT EXISTS (SELECT 1 FROM dgp_staff_roles WHERE name_key=?)')
      .bind(current.name_key, current.name_key)
  );
  const results=await db.batch(statements);
  if (!results[0].meta.changes) throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  return staffPublic(db);
}
async function staffRoutes(request, env, url, origin) {
  if (!env.DB) throw new ApiError(503,'Справочник сотрудников временно недоступен.');
  const db=staffDb(env), path=url.pathname;
  if (path==='/api/staff/login' && request.method==='POST') return send(await staffLogin(request,env,db),200,origin);
  if (path==='/api/staff/session' && request.method==='GET') {
    const {name,role,login}=await staffSession(request,env);return send({name,role,login},200,origin);
  }
  if (path==='/api/staff/logout' && request.method==='POST') {
    const token=staffAuthToken(request);if(token)await db.prepare('DELETE FROM dgp_staff_logins WHERE digest=?').bind(await hash(token)).run();
    return send({ok:true},200,origin);
  }
  if (path==='/api/staff' && request.method==='GET') {
    await staffSession(request,env);return send(await staffPublic(db),200,origin);
  }
  if (path==='/api/staff' && request.method==='PUT') {
    await requireCatalogAdmin(request,env);return send(await updateStaff(request,db),200,origin);
  }
  if (path==='/api/staff' && request.method==='DELETE') {
    await requireCatalogAdmin(request,env);return send(await deleteStaff(request,db),200,origin);
  }
  if (/^\/api\/staff\/(password|reset|forgot|recover)(\/|$)/.test(path) || path==='/api/staff/password-reset')
    throw new ApiError(400,'Смена и сброс пароля по почте не поддерживаются.');
  throw new ApiError(404,'Операция со справочником сотрудников отсутствует.');
}

const starterResourceCodes = [
  ['Теплоснабжение', '057002'],
  ['Газоснабжение', '057201'],
  ['Водоснабжение', '061201'],
  ['Электроснабжение', '057301'],
  ['Электроснабжение', '057101'],
  ['Водоотведение', '068601']
];
const resourceCodesReady = new WeakMap();
async function prepareResourceCodes(db) {
  let ready = resourceCodesReady.get(db);
  if (!ready) {
    ready = (async () => {
      const count = await db.prepare('SELECT COUNT(*) AS n FROM dgp_resource_codes').first();
      if (Number(count?.n) > 0) return;
      await db.batch(starterResourceCodes.map(([resource, code]) =>
        db.prepare('INSERT INTO dgp_resource_codes(code,resource) VALUES(?,?) ON CONFLICT(code) DO NOTHING').bind(code, resource)
      ));
    })();
    resourceCodesReady.set(db, ready);
    ready.catch(() => resourceCodesReady.delete(db));
  }
  await ready;
}
async function listResourceCodes(db) {
  await prepareResourceCodes(db);
  const rows = (await db.prepare('SELECT resource, code FROM dgp_resource_codes ORDER BY resource, code').all()).results;
  return { codes: rows.map(row => ({ resource: row.resource, code: row.code })) };
}
async function saveResourceCodes(request, db) {
  await prepareResourceCodes(db);
  const body = await staffBody(request);
  const resource = typeof body.resource === 'string' ? body.resource.trim() : '';
  if (!resource || resource.length > 100) throw new ApiError(400, 'Укажите ресурс.');
  if (!Array.isArray(body.codes)) throw new ApiError(400, 'Передайте коды ресурса.');
  const codes = [];
  for (const raw of body.codes) {
    if (typeof raw !== 'string') throw new ApiError(400, 'Код ресурса должен быть строкой.');
    const code = raw.trim();
    if (!code) continue;
    if (code.length > 32) throw new ApiError(400, 'Код ресурса слишком длинный.');
    if (codes.includes(code)) throw new ApiError(409, 'Этот код ресурса уже указан.');
    codes.push(code);
  }
  for (const code of codes) {
    const taken = await db.prepare('SELECT resource FROM dgp_resource_codes WHERE code=?').bind(code).first();
    if (taken && taken.resource !== resource) throw new ApiError(409, 'Этот код ресурса уже указан у другого ресурса.');
  }
  const statements = [
    db.prepare('DELETE FROM dgp_resource_codes WHERE resource=?').bind(resource),
    ...codes.map(code => db.prepare('INSERT INTO dgp_resource_codes(code,resource) VALUES(?,?)').bind(code, resource))
  ];
  try {
    await db.batch(statements);
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(String(error?.message || '')))
      throw new ApiError(409, 'Этот код ресурса уже указан у другого ресурса.');
    throw error;
  }
  return listResourceCodes(db);
}
async function resourceCodeRoutes(request, env, origin) {
  if (!env.DB) throw new ApiError(503, 'Справочник кодов ресурсов временно недоступен.');
  const db = staffDb(env);
  if (request.method === 'GET') {
    await staffSession(request, env);
    return send(await listResourceCodes(db), 200, origin);
  }
  if (request.method === 'PUT') {
    await requireCatalogAdmin(request, env);
    return send(await saveResourceCodes(request, db), 200, origin);
  }
  throw new ApiError(405, 'Метод для кодов ресурсов не поддерживается.');
}
async function assertResourceServiceCode(db, snapshot) {
  await prepareResourceCodes(db);
  const code = typeof snapshot.serviceCode === 'string' ? snapshot.serviceCode.trim() : '';
  const resource = typeof snapshot.resource === 'string' ? snapshot.resource : '';
  const mapped = code
    ? (await db.prepare('SELECT resource FROM dgp_resource_codes WHERE code=?').bind(code).first())?.resource
    : '';
  if (typeof snapshot.resourceChoice === 'string' && snapshot.resourceChoice && snapshot.resourceChoice === resource) return;
  if (mapped) {
    if (resource !== mapped) throw new ApiError(400, 'Ресурс заявки не соответствует коду Портала из справочника.');
    return;
  }
  if (resource !== 'Не определено') throw new ApiError(400, 'Неизвестный код Портала оставляет ресурс «Не определено».');
}

// Shared, versioned reference data. Staged parts stay inaccessible until the head moves.
const catalogPartLimit = 4096;
const catalogChunkBytes = 4 * 1024 * 1024;
const catalogSingleFeatureBytes = 12 * 1024 * 1024;
const catalogIndexBytes = 1200 * 1024; // below D1's 2 MiB maximum row size
const catalogCoordDepth = {Point:0, MultiPoint:1, LineString:1, MultiLineString:2, Polygon:2, MultiPolygon:3};
const catalogBad = message => { throw new ApiError(400, message); };
const catalogKey = (id, part, digest) => 'catalogs/v1/'+id+'/'+part+'/'+digest+'.geojson';

async function catalogReadJson(req, limit) {
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ApiError(415,'Передайте часть GeoJSON в формате JSON.');
  }
  if(Number(req.headers.get('Content-Length')) > limit) throw new ApiError(413,'Превышен размер части GeoJSON.');
  if(!req.body) catalogBad('Пустой запрос.');
  const reader = req.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
  let bytes = 0, text = '';
  try {
    for(;;) {
      const {done,value} = await reader.read();
      if(done) break;
      bytes += value.byteLength;
      if(bytes > limit) {await reader.cancel(); throw new ApiError(413,'Превышен размер части GeoJSON.');}
      text += decoder.decode(value,{stream:true});
    }
    return {value:JSON.parse(text+decoder.decode()),bytes};
  } catch(e) {
    if(e instanceof ApiError) throw e;
    catalogBad('Не удалось прочитать JSON в кодировке UTF-8.');
  } finally {reader.releaseLock();}
}
function catalogCoordinates(value, depth) {
  if(!Array.isArray(value)) catalogBad('Координаты должны быть массивом.');
  if(depth === 0) {
    if(value.length < 2 || value.length > 4 || !value.every(Number.isFinite) ||
      Math.abs(value[0]) > 180 || Math.abs(value[1]) > 90) catalogBad('Нужны географические координаты GeoJSON в WGS 84.');
    return;
  }
  for(const item of value) catalogCoordinates(item,depth-1);
}
function catalogGeometry(geometry, depth=0) {
  if(geometry === null) return null;
  if(!geometry || typeof geometry !== 'object' || depth > 8) catalogBad('Некорректная геометрия объекта.');
  if(geometry.type==='GeometryCollection') {
    if(!Array.isArray(geometry.geometries)) catalogBad('Некорректная коллекция геометрий.');
    return {type:'GeometryCollection',geometries:geometry.geometries.map(item=>catalogGeometry(item,depth+1))};
  }
  if(typeof geometry.type!=='string' || !Object.hasOwn(catalogCoordDepth,geometry.type)) catalogBad('Неизвестный тип геометрии GeoJSON.');
  catalogCoordinates(geometry.coordinates,catalogCoordDepth[geometry.type]);
  return {type:geometry.type,coordinates:geometry.coordinates};
}
function catalogPublicFeature(raw, kind) {
  if(raw?.type!=='Feature' || !Object.hasOwn(raw,'geometry')) catalogBad('Каждая запись должна иметь тип Feature и поле geometry.');
  const props=raw.properties;
  if(props!==null && (typeof props!=='object' || Array.isArray(props))) catalogBad('Неверные атрибуты объекта GeoJSON.');
  const cad=props?.cadnumber ?? null;
  if(cad!==null && (typeof cad!=='string' || !cadastral.test(cad))) catalogBad('Неверный формат кадастрового номера.');
  const properties={cadnumber:cad};
  if(kind==='ksio') {
    const act=props?.shortNameKsio ?? null;
    if(act!==null && (typeof act!=='string' || act.length>100 || /[\u0000-\u001f\u007f<>]/.test(act)))
      catalogBad('Некорректный идентификатор КСИО.');
    properties.shortNameKsio=act?.trim() || null;
  }
  // Rebuild every object, including GeometryCollection, so foreign members never become public.
  return {type:'Feature',properties,geometry:catalogGeometry(raw.geometry)};
}
function catalogDescriptor(row) {
  return {id:row.id,kind:row.kind,parts:row.parts,features:row.features,createdAt:row.published_at};
}
async function catalogCurrent(db) {
  const {results}=await db.prepare(`SELECT v.* FROM dgp_catalog_heads h
    JOIN dgp_catalog_versions v ON v.id=h.version_id WHERE v.published_at IS NOT NULL`).all();
  const catalogs={ksio:null,parcels:null};
  for(const row of results) catalogs[row.kind]=catalogDescriptor(row);
  return {catalogs};
}
async function catalogBegin(req, db, kind) {
  const {value}=await catalogReadJson(req,1024);
  if(!exactKeys(value,['id','base']) || typeof value.id!=='string' || !uuidV4.test(value.id) ||
      !(value.base===null || (typeof value.base==='string' && uuidV4.test(value.base)))) catalogBad('Некорректный идентификатор версии.');
  const created=await db.prepare(`INSERT INTO dgp_catalog_versions(id,kind,base_id,created_at)
    SELECT ?,?,?,? WHERE (SELECT version_id FROM dgp_catalog_heads WHERE kind=?) IS ?
    ON CONFLICT(id) DO NOTHING`).bind(value.id,kind,value.base,new Date().toISOString(),kind,value.base).run();
  if(!created.meta.changes) {
    const prev=await db.prepare('SELECT kind,base_id FROM dgp_catalog_versions WHERE id=?').bind(value.id).first();
    if(!prev || prev.kind!==kind || prev.base_id!==value.base) throw new ApiError(409,'Другая версия уже опубликована. Обновите справочник.');
  }
  return {id:value.id};
}
async function catalogStaging(db, kind, id) {
  const item=await db.prepare('SELECT * FROM dgp_catalog_versions WHERE id=? AND kind=?').bind(id,kind).first();
  if(!item) throw new ApiError(404,'Загрузка не найдена.');
  return item;
}
async function catalogWritePart(req,env,db,kind,id,part) {
  const version=await catalogStaging(db,kind,id);
  const {value,bytes}=await catalogReadJson(req,catalogSingleFeatureBytes);
  if(value?.type!=='FeatureCollection' || !Array.isArray(value.features) || !value.features.length)
    catalogBad('Непустая часть FeatureCollection обязательна.');
  if(value.features.length>5000 || (bytes>catalogChunkBytes && value.features.length!==1))
    throw new ApiError(413,'Разделите GeoJSON на части меньшего размера.');
  const features=value.features.map(f=>catalogPublicFeature(f,kind));
  const rows=features.map(({properties:p})=>kind==='ksio'?[p.cadnumber,p.shortNameKsio]:[p.cadnumber]);
  const index=JSON.stringify(rows);
  if(new TextEncoder().encode(index).length>catalogIndexBytes) throw new ApiError(413,'Разделите индекс на части меньшего размера.');
  const text=JSON.stringify({type:'FeatureCollection',features});
  const digest=await hash(text);
  const lookup=()=>db.prepare('SELECT hash FROM dgp_catalog_parts WHERE version_id=? AND part=?').bind(id,part).first();
  const existing=await lookup();
  const same=()=>({part,features:features.length});
  if(existing?.hash===digest) return same();
  if(existing || version.published_at) throw new ApiError(409,'В этой позиции уже сохранены другие данные или версия опубликована.');
  const key=catalogKey(id,part,digest);
  await env.BUCKET.put(key,text,{httpMetadata:{contentType:'application/geo+json; charset=utf-8'}});
  const stored=await db.prepare(`INSERT INTO dgp_catalog_parts(version_id,part,hash,features,named,index_rows)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM dgp_catalog_versions WHERE id=? AND published_at IS NULL)
    ON CONFLICT(version_id,part) DO NOTHING`).bind(id,part,digest,rows.length,rows.filter(r=>r[0]!==null).length,index,id).run();
  if(!stored.meta.changes && (await lookup())?.hash!==digest) {
    await env.BUCKET.delete(key);
    throw new ApiError(409,'Часть уже занята или версия опубликована.');
  }
  return same();
}
async function catalogPublish(req,db,kind,id) {
  const {value}=await catalogReadJson(req,256);
  if(!exactKeys(value,['parts']) || !Number.isInteger(value.parts) || value.parts<1 || value.parts>catalogPartLimit)
    catalogBad('Некорректное количество частей.');
  const n=value.parts, version=await catalogStaging(db,kind,id);
  if(version.published_at) {
    if(version.parts!==n) throw new ApiError(409,'У опубликованной версии другое количество частей.');
    return catalogDescriptor(version);
  }
  // Both statements commit together. The predicate tests completeness AND current head in the same write.
  // Concurrent uploads built on a superseded head cannot replace it.
  const [head]=await db.batch([
    db.prepare(`INSERT INTO dgp_catalog_heads(kind,version_id)
      SELECT v.kind,v.id FROM dgp_catalog_versions v WHERE v.id=? AND v.kind=? AND v.published_at IS NULL
      AND v.base_id IS NOT DISTINCT FROM (SELECT version_id FROM dgp_catalog_heads WHERE kind=v.kind)
      AND EXISTS(SELECT 1 FROM dgp_catalog_parts p WHERE p.version_id=v.id GROUP BY p.version_id
        HAVING COUNT(*)=? AND MAX(p.part)=? AND MIN(p.part)=0 AND SUM(p.named)>0)
      ON CONFLICT(kind) DO UPDATE SET version_id=excluded.version_id`).bind(id,kind,n,n-1),
    db.prepare(`UPDATE dgp_catalog_versions SET published_at=?,parts=?,
      features=(SELECT SUM(p.features) FROM dgp_catalog_parts p WHERE p.version_id=?)
      WHERE id=? AND published_at IS NULL AND (SELECT version_id FROM dgp_catalog_heads WHERE kind=?)=?`)
      .bind(new Date().toISOString(),n,id,id,kind,id)
  ]);
  const final=await catalogStaging(db,kind,id);
  if(!head.meta.changes && !final.published_at) {
    throw new ApiError(409,'Проверьте полноту частей, наличие кадастровых номеров и актуальность исходной версии. Действующий справочник сохранён.');
  }
  return catalogDescriptor(final);
}
async function catalogReadIndex(db,id,url) {
  const raw=url.searchParams.get('from')??'0';
  if(!/^\d{1,4}$/.test(raw) || +raw>=catalogPartLimit) catalogBad('Неверный номер части.');
  // Group small per-part indexes to limit round trips on city-wide files.
  // Read only sizes first so unusually long source identifiers cannot inflate a response above the cap.
  const sizes=(await db.prepare(`SELECT part,length(CAST(index_rows AS BLOB)) AS bytes FROM dgp_catalog_parts
    WHERE version_id=? AND part>=? ORDER BY part LIMIT 33`).bind(id,+raw).all()).results;
  if(!sizes.length) return {parts:[],next:null};
  let used=0, end=0;
  while(end<Math.min(32,sizes.length) && (!end || used+sizes[end].bytes<=catalogIndexBytes)) {
    used+=sizes[end++].bytes;
  }
  const {results}=await db.prepare(`SELECT part,index_rows FROM dgp_catalog_parts
    WHERE version_id=? AND part BETWEEN ? AND ? ORDER BY part`).bind(id,sizes[0].part,sizes[end-1].part).all();
  return {parts:results.map(row=>({part:row.part,rows:JSON.parse(row.index_rows)})),next:sizes[end]?.part??null};
}
async function handleCatalog(request,env,db,url,origin) {
  if(request.method==='GET') await staffSession(request,env);
  if(url.pathname==='/api/catalogs' && request.method==='GET') return send(await catalogCurrent(db),200,origin);
  const paths=url.pathname.split('/').slice(3);
  const [kind,branch,id,action,arg]=paths;
  if(!['ksio','parcels'].includes(kind)) throw new ApiError(404,'Справочник не найден.');
  if(branch==='uploads' && ['POST','PUT'].includes(request.method)) {
    await requireCatalogAdmin(request,env);
    if(!env.BUCKET) throw new ApiError(503,'Хранилище справочников временно недоступно.');
    if(paths.length===2 && request.method==='POST') return send(await catalogBegin(request,db,kind),200,origin);
    if(typeof id!=='string' || !uuidV4.test(id)) catalogBad('Некорректная версия загрузки.');
    if(action==='parts' && paths.length===5 && /^\d{1,4}$/.test(arg) && +arg<catalogPartLimit && request.method==='PUT')
      return send(await catalogWritePart(request,env,db,kind,id,+arg),200,origin);
    if(action==='complete' && paths.length===4 && request.method==='POST') return send(await catalogPublish(request,db,kind,id),200,origin);
  }
  if(request.method!=='GET' || typeof branch!=='string' || !uuidV4.test(branch)) throw new ApiError(404,'Версия справочника не найдена.');
  const version=await db.prepare('SELECT parts FROM dgp_catalog_versions WHERE id=? AND kind=? AND published_at IS NOT NULL').bind(branch,kind).first();
  if(!version) throw new ApiError(404,'Публичная версия справочника не найдена.');
  if(id==='indices' && paths.length===3) return send(await catalogReadIndex(db,branch,url),200,origin);
  if(id==='geometry' && paths.length===4 && /^\d{1,4}$/.test(action) && +action<version.parts) {
    const part=await db.prepare('SELECT hash FROM dgp_catalog_parts WHERE version_id=? AND part=?').bind(branch,+action).first();
    if(!part) throw new ApiError(404,'Часть не найдена.');
    const data=await env.BUCKET.get(catalogKey(branch,+action,part.hash));
    if(!data) throw new ApiError(503,'Не удалось получить геометрию справочника.');
    const headers=new Headers(send(null,200,origin).headers);
    headers.set('Content-Type','application/geo+json; charset=utf-8');
    headers.set('Cache-Control','private, no-store');
    return new Response(data.body,{headers});
  }
  throw new ApiError(404,'Ресурс справочника не найден.');
}

// Only a reviewed, published manifest grants public access to a stored document.
const materialSetLimit = 300 * 1024 * 1024;
const materialChunkSize = 8 * 1024 * 1024;
const materialLimitMessage = 'Общий размер комплекта не должен превышать 300 МБ';
const materialHashPattern = /^[a-f0-9]{64}$/;
function materialScheme(value) {
  if(typeof value !== 'string' || value !== value.trim() || !value ||
     value.length>180 || /[\x00-\x1f\x7f]/u.test(value)) throw new ApiError(400,'Некорректный идентификатор КСИО.');
  return value;
}
function materialRow(f) {
  if(f?.size>materialSetLimit)throw new ApiError(413,materialLimitMessage);
  if (!f || !exactKeys(f,['path','sha','size','type']) || !materialHashPattern.test(f.sha) || !Number.isSafeInteger(f.size) ||
      f.size<1 || typeof f.path!=='string' || f.path.length>360 ||
      /[\\:\x00-\x1f\x7f]/.test(f.path) || f.path.split('/').some(s=>!s || s.trim()!==s || s.startsWith('.') || s.length>150) ||
      /(?:переписк|письм|паспорт|(?:^|[\s_/-])e-?mail|\.xlsx?\b|\.xlsm\b)/i.test(f.path) ||
      !((f.type==='pdf'&&/\.pdf$/i.test(f.path)) || (f.type==='txt'&&/\.txt$/i.test(f.path)))) {
    throw new ApiError(400,'В комплекте допустимы только технические PDF и TXT с корректными именами.');
  }
  return {path:f.path,sha:f.sha,size:f.size,type:f.type};
}
async function materialPayload(request,limit) {
  const tooLarge=()=>new ApiError(413,materialLimitMessage+' Большие файлы загружаются частями.');
  if (Number(request.headers.get('Content-Length'))>limit || !request.body) throw tooLarge();
  const reader=request.body.getReader(), chunks=[];
  let size=0;
  try {
    for(;;) {
      const part=await reader.read();if(part.done)break;
      size+=part.value.byteLength;
      if(size>limit){await reader.cancel();throw tooLarge();}
      chunks.push(part.value);
    }
  } finally {reader.releaseLock();}
  if(!size)throw new ApiError(400,'Пустой файл.');
  if(chunks.length===1)return chunks[0];
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}
function inspectMaterialSegment(bytes,type,first,last) {
  if(type==='pdf'){
    const decoder=new TextDecoder('windows-1252');
    for(let i=0;i<bytes.length;i+=65536){
      const section=decoder.decode(bytes.subarray(Math.max(0,i-24),i+65536));
      if(/\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|Encrypt)\b/.test(section))
        throw new ApiError(400,'PDF содержит вложение, активное содержимое или защиту чтения.');
    }
  }else{
    try{
      const decoder=new TextDecoder('utf-8',{fatal:true});
      // A segment can begin or end inside a UTF-8 character. Its edges are
      // validated with the adjacent segment when the manifest is committed.
      let start=0;
      if(!first)while(start<Math.min(3,bytes.length) && (bytes[start]&192)===128)start++;
      for(let i=start;i<bytes.length;i+=65536){
        if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(decoder.decode(bytes.subarray(i,i+65536),{stream:true})))throw Error();
      }
      if(last)decoder.decode();
    }catch{throw new ApiError(400,'TXT должен содержать обычный текст в UTF-8.');}
  }
}
function materialPdfEnds(first,last,lastEof) {
  if(!new TextDecoder().decode(first.subarray(0,5)).startsWith('%PDF-') ||
     (!new TextDecoder().decode(last.subarray(-1024)).includes('%%EOF') && !(lastEof>=5&&lastEof<=1024)))
    throw new ApiError(400,'Содержимое файла не похоже на PDF.');
}
function materialObject(f) {return 'dgp-ksio-documents/'+f.sha+'.'+f.type;}
function materialChunkKey(type,sha){return 'dgp-ksio-document-parts/'+type+'/'+sha;}
const materialHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const materialUnhex=s=>Uint8Array.from(s.match(/../g)||[],b=>parseInt(b,16));
async function saveMaterialChunk(req,bucket,id,type,origin) {
  const bytes=await materialPayload(req,materialChunkSize);
  if(materialHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))!==id)
    throw new ApiError(400,'Контрольная сумма части файла не совпала.');
  inspectMaterialSegment(bytes,type,false,false);
  const tail=bytes.subarray(-1024);
  const endMarker=type==='pdf'?new TextDecoder('windows-1252').decode(tail).lastIndexOf('%%EOF'):-1;
  await bucket.put(materialChunkKey(type,id),bytes,{customMetadata:{
    first:materialHex(bytes.subarray(0,24)),last:materialHex(bytes.subarray(-24)),
    eof:String(endMarker<0?-1:tail.length-endMarker)
  }});
  return send({size:bytes.length},200,origin);
}
async function finishMaterialChunks(req,bucket,id,type,origin) {
  const {parts}=await parseBody(req,8192);
  if(!Array.isArray(parts)||!parts.length)throw new ApiError(400,'Не указаны части файла.');
  if(parts.length>Math.ceil(materialSetLimit/materialChunkSize))throw new ApiError(413,materialLimitMessage);
  if(!parts.every((p,i)=>p && materialHashPattern.test(p.hash) && Number.isSafeInteger(p.size) && p.size>0 &&
      (i===parts.length-1?p.size<=materialChunkSize:p.size===materialChunkSize)))throw new ApiError(400,'Неверный состав файла.');
  if(parts.reduce((sum,p)=>sum+p.size,0)>materialSetLimit)throw new ApiError(413,materialLimitMessage);
  if(await hash('\x00ksio-'+type+'\n'+parts.map(p=>p.size+':'+p.hash).join('\n'))!==id)throw new ApiError(400,'Состав файла изменился.');
  const size=parts.reduce((sum,p)=>sum+p.size,0);
  let previous=null,first=null,last=null,eof=-1,previousEof=-1;
  for(let i=0;i<parts.length;i++){
    const p=parts[i],part=await bucket.head(materialChunkKey(type,p.hash)),m=part?.customMetadata;
    if(!m || p.size!==part.size)throw new ApiError(409,'Одна из частей не загружена. Повторите сохранение.');
    const lead=materialUnhex(m.first);
    if(!first){first=lead;inspectMaterialSegment(lead,type,true,false);}
    if(previous){
      const edge=new Uint8Array(previous.length+lead.length);
      edge.set(previous);edge.set(lead,previous.length);
      inspectMaterialSegment(edge,type,false,false);
      if(i===parts.length-1 && type==='pdf'){
        const marker=new TextDecoder('windows-1252').decode(edge).lastIndexOf('%%EOF');
        if(marker>=0)eof=p.size+previous.length-marker;
        if(previousEof>=0 && (eof<0 || previousEof+p.size<eof))eof=previousEof+p.size;
      }
    }
    previous=last=materialUnhex(m.last);
    previousEof=Number(m.eof);
  }
  inspectMaterialSegment(last,type,false,true);
  if(type==='pdf')materialPdfEnds(first,last,previousEof>=0?previousEof:eof);
  await bucket.put(materialObject({sha:id,type}),JSON.stringify(parts),{customMetadata:{encoding:'parts-v1',bytes:String(size)}});
  return send({ok:true,size},200,origin);
}
function storedMaterialBytes(object) {
  return object?.customMetadata?.encoding==='parts-v1' ? Number(object.customMetadata.bytes) : object?.size;
}
function streamBucketParts(bucket,parts,keyFor){
  let index=0,reader;
  return new ReadableStream({
    async pull(controller){
      for(;;){
        if(!reader){
          if(index===parts.length){controller.close();return;}
          const object=await bucket.get(keyFor(parts[index++]));
          if(!object)throw Error('Не удалось получить часть файла.');
          reader=object.body.getReader();
        }
        const {value,done}=await reader.read();
        if(!done){controller.enqueue(value);return;}
        reader.releaseLock();reader=null;
      }
    },
    async cancel(reason){if(reader)await reader.cancel(reason);}
  });
}
function staleMaterialSet(){return new ApiError(409,'Комплект уже изменён. Откройте список материалов заново.');}
async function verifyMaterialObjects(bucket,files){
 const unique=[...new Map(files.map(f=>[materialObject(f)+':'+f.size,f])).values()];
 for(let i=0;i<unique.length;i+=5){
  const slice=unique.slice(i,i+5),heads=await Promise.all(slice.map(f=>bucket.head(materialObject(f))));
  if(heads.some((h,j)=>storedMaterialBytes(h)!==slice[j].size))throw new ApiError(409,'Один из загруженных файлов недоступен. Повторите отправку комплекта.');
 }
}
async function publishMaterialSet(db,scheme,base,descriptor,origin){
 const date=new Date().toISOString();
 const op=base===0
   ?db.prepare('INSERT INTO dgp_ksio_materials (scheme,revision,files,updated_at) VALUES (?,1,?,?) ON CONFLICT(scheme) DO NOTHING').bind(scheme,descriptor,date)
   :db.prepare('UPDATE dgp_ksio_materials SET revision=revision+1,files=?,updated_at=? WHERE scheme=? AND revision=?').bind(descriptor,date,scheme,base);
 // Unreachable metadata from superseded or abandoned drafts can be discarded only
 // once this revision is visible. The referenced files in R2 are independent.
 const prune=db.prepare(`DELETE FROM dgp_material_drafts WHERE scheme=? AND base_revision<=?
   AND json_quote(id)<>? AND EXISTS(SELECT 1 FROM dgp_ksio_materials WHERE scheme=? AND revision=? AND files=?)`)
   .bind(scheme,base,descriptor,scheme,base+1,descriptor);
 const [commit]=await db.batch([op,prune]);
 if(!commit.meta.changes){
  const last=await db.prepare('SELECT revision,files FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
  if(last?.revision!==base+1||last.files!==descriptor)throw staleMaterialSet();
 }
 return send({revision:base+1},200,origin);
}
function materialDraftRows(db,id,offset,limit){
 return db.prepare('SELECT path,sha,size,type FROM dgp_material_draft_files WHERE draft=? AND ordinal>=? ORDER BY ordinal LIMIT ?').bind(id,offset,limit).all().then(r=>r.results);
}
async function handleMaterialDraft(request,env,db,match,origin){
 await requireMaterialEditor(request,env);
 const [,id,action,position]=match,b=await parseBody(request);
 const read=()=>db.prepare('SELECT scheme,base_revision,count,bytes,sealed FROM dgp_material_drafts WHERE id=?').bind(id).first();
 let d=await read();
 if(!action){
  if(!exactKeys(b,['scheme','baseRevision'])||!Number.isSafeInteger(b.baseRevision)||b.baseRevision<0)throw new ApiError(400,'Проверьте редакцию папки.');
  const scheme=materialScheme(b.scheme);
  if(!d){
   const current=await db.prepare('SELECT revision FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
   if((current?.revision||0)!==b.baseRevision)throw staleMaterialSet();
   await db.prepare('INSERT INTO dgp_material_drafts(id,scheme,base_revision) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,scheme,b.baseRevision).run();
   d=await read();
  }
  if(d.scheme!==scheme||d.base_revision!==b.baseRevision)throw staleMaterialSet();
  return send({count:d.count},200,origin);
 }
 if(!d)throw new ApiError(404,'Загрузка состава не найдена.');
 if(action==='publish'){
  if(!exactKeys(b,['count'])||!Number.isSafeInteger(b.count)||b.count!==d.count)throw new ApiError(409,'Не все документы включены в состав.');
  await db.prepare('UPDATE dgp_material_drafts SET sealed=1 WHERE id=? AND count=?').bind(id,b.count).run();
  d=await read();
  if(!d.sealed||d.count!==b.count)throw staleMaterialSet();
  return publishMaterialSet(db,d.scheme,d.base_revision,JSON.stringify(id),origin);
 }
 const offset=Number(position);
 if(!Array.isArray(b)||!b.length||!Number.isSafeInteger(offset))throw new ApiError(400,'Проверьте список документов.');
 const files=b.map(materialRow),size=files.reduce((s,f)=>s+f.size,0);
 const accepted=async()=>{
  const rows=await materialDraftRows(db,id,offset,files.length);
  if(JSON.stringify(rows)!==JSON.stringify(files))throw staleMaterialSet();
  return send({count:offset+files.length},200,origin);
 };
 if(offset<d.count)return accepted();
 if(d.sealed||offset!==d.count)throw staleMaterialSet();
 if(d.bytes+size>materialSetLimit)throw new ApiError(413,materialLimitMessage);
 await verifyMaterialObjects(env.BUCKET,files);
 const data=files.map(f=>({...f,key:f.path.toLowerCase()}));
 const insert=db.prepare(`INSERT INTO dgp_material_draft_files(draft,ordinal,path_key,path,sha,size,type)
  SELECT d.id,d.count+j.key,json_extract(j.value,'$.key'),json_extract(j.value,'$.path'),json_extract(j.value,'$.sha'),
    json_extract(j.value,'$.size'),json_extract(j.value,'$.type')
  FROM dgp_material_drafts d, json_each(?) j
  WHERE d.id=? AND d.sealed=0 AND d.count=?`).bind(JSON.stringify(data),id,offset);
 const advance=db.prepare('UPDATE dgp_material_drafts SET count=count+?,bytes=bytes+? WHERE id=? AND sealed=0 AND count=?').bind(files.length,size,id,offset);
 try{
  const [,ack]=await db.batch([insert,advance]);
  if(!ack.meta.changes)return accepted();
 }catch(e){
  if(/UNIQUE constraint failed.*path_key/i.test(String(e?.message)))throw new ApiError(400,'В комплекте повторяются имена документов.');
  throw e;
 }
 return send({count:offset+files.length},200,origin);
}
async function handleSchemeMaterials(request,env) {
 const u=new URL(request.url),path=u.pathname, origin=request.headers.get('Origin');
 if(!path.startsWith('/api/materials/'))return null;
 if(request.method==='GET') await staffSession(request,env);
 if(!env.DB||!env.BUCKET)throw new ApiError(503,'Хранилище материалов КСИО временно недоступно.');
 const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
 const draft=/^\/api\/materials\/drafts\/([a-f0-9]{64})(?:\/(publish|items\/(\d+)))?$/.exec(path);
 if(request.method==='PUT'&&draft)return handleMaterialDraft(request,env,db,draft,origin);
 const upload=/^\/api\/materials\/(chunks|manifests)\/([a-f0-9]{64})\.(pdf|txt)$/.exec(path);
 if(request.method==='PUT' && upload){
   await requireMaterialEditor(request,env);
   const [,action,id,type]=upload;
   return action==='chunks'?saveMaterialChunk(request,env.BUCKET,id,type,origin):finishMaterialChunks(request,env.BUCKET,id,type,origin);
 }
 const file=/^\/api\/materials\/objects\/([a-f0-9]{64})\.(pdf|txt)$/.exec(path);
 if(request.method==='PUT' && file){
   await requireMaterialEditor(request,env);
   const [,sha,type]=file,bytes=await materialPayload(request,32*1024*1024);
   inspectMaterialSegment(bytes,type,true,true);
   if(type==='pdf')materialPdfEnds(bytes,bytes,-1);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(digest!==sha)throw new ApiError(400,'Контрольная сумма файла не совпала.');
   await env.BUCKET.put(materialObject({sha,type}),bytes);
   return send({ok:true,size:bytes.byteLength},200,origin);
 }
 if(path==='/api/materials/sets' && request.method==='PUT') {
   await requireMaterialEditor(request,env);
   const b=await parseBody(request);
   const {publicReview,...body}=b||{};
   // Previous browser builds included publicReview. The flag no longer gates publication.
   const legacy=exactKeys(body,['scheme','baseRevision','files']);
   if(!(legacy||exactKeys(body,['scheme','baseRevision','files','keep'])) ||
      !Number.isSafeInteger(b.baseRevision)||b.baseRevision<0||!Array.isArray(b.files)||
      (!legacy&&!Array.isArray(b.keep))||(legacy&&!b.files.length))
     throw new ApiError(400,'Проверьте состав комплекта.');
   const scheme=materialScheme(b.scheme),keep=(b.keep||[]).map(materialRow),added=b.files.map(materialRow);
   const files=[...keep,...added],seen=new Set(files.map(x=>x.path.toLowerCase()));
   if(files.reduce((sum,f)=>sum+f.size,0)>materialSetLimit)throw new ApiError(413,materialLimitMessage);
   if(seen.size!==files.length)throw new ApiError(400,'В комплекте повторяются имена документов.');
   const json=JSON.stringify(files);
   if(keep.length){
     const prior=await db.prepare('SELECT revision,files FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
     if(prior?.revision===b.baseRevision+1 && prior.files===json)return send({revision:prior.revision},200,origin);
     if(!prior||prior.revision!==b.baseRevision)throw new ApiError(409,'Комплект уже изменён. Откройте список материалов заново.');
     const previous=JSON.parse(prior.files);
     const existing=new Map(Array.isArray(previous)?previous.map(f=>[f.path,f]):[]);
     if(typeof previous==='string')for(const f of keep){
       const old=await db.prepare('SELECT path,sha,size,type FROM dgp_material_draft_files WHERE draft=? AND path_key=?').bind(previous,f.path.toLowerCase()).first();
       if(old)existing.set(old.path,old);
     }
     for(const f of keep){
       const old=existing.get(f.path);
       if(!old||old.sha!==f.sha||old.type!==f.type||old.size!==f.size)
         throw new ApiError(409,'Сохранённый документ изменился. Откройте список материалов заново.');
     }
   }
   await verifyMaterialObjects(env.BUCKET,added);
   return publishMaterialSet(db,scheme,b.baseRevision,json,origin);
 }
 const part=/^\/api\/materials\/files\/(\d+)$/.exec(path);
 if(request.method==='GET' && (path==='/api/materials/sets'||part)) {
   const scheme=materialScheme(u.searchParams.get('scheme'));
   const record=await db.prepare('SELECT revision,files,updated_at FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
   const descriptor=record?JSON.parse(record.files):[],paged=typeof descriptor==='string';
   const rev=u.searchParams.get('revision');
   if(rev!==null && String(record?.revision||0)!==rev)throw staleMaterialSet();
   if(!part){
     const out={scheme,revision:record?.revision||0,updatedAt:record?.updated_at||null,files:[]};
     if(!paged)return send({...out,files:descriptor},200,origin);
     const offset=Number(u.searchParams.get('offset')||0);
     if(!Number.isSafeInteger(offset)||offset<0)throw new ApiError(400,'Неверная позиция в списке.');
     const pageSize=200;
     // Older browser builds expect the complete array from a single GET.
     if(!u.searchParams.has('offset')){
       for(let i=0;;i+=pageSize){
         const rows=await materialDraftRows(db,descriptor,i,pageSize);out.files.push(...rows);
         if(rows.length<pageSize)break;
       }
       return send(out,200,origin);
     }
     const files=await materialDraftRows(db,descriptor,offset,pageSize+1);
     const more=files.length>pageSize;if(more)files.pop();
     return send({...out,files,next:more?offset+files.length:null},200,origin);
   }
   if(!record||rev===null)throw staleMaterialSet();
   const index=Number(part[1]);
   if(!Number.isSafeInteger(index))throw new ApiError(404,'Файл не найден.');
   const f=paged?(await db.prepare('SELECT path,sha,size,type FROM dgp_material_draft_files WHERE draft=? AND ordinal=?').bind(descriptor,index).first()):descriptor[index];
   if(!f)throw new ApiError(404,'Файл не найден.');
   const obj=await env.BUCKET.get(materialObject(f));
   if(!obj)throw new ApiError(503,'Файл временно недоступен.');
   const headers=send(null,200,origin).headers;
   headers.set('Content-Type','application/octet-stream');
   headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.path.split('/').pop()));
   headers.set('Content-Length',String(f.size));
   const body=obj.customMetadata?.encoding==='parts-v1'?streamBucketParts(env.BUCKET,await obj.json(),p=>materialChunkKey(f.type,p.hash)):obj.body;
   return new Response(body,{headers});
 }
 throw new ApiError(404,'Ресурс материалов не найден.');
}

// The public archive and the employee's private checkpoint commit in a single row update.
const workSnapshotBytes = 1700 * 1024;
const workStrings = new Set(('incoming object address applicant rso category cad resource kind basis actions act sheets border result note '+
  'number exampleId origin applicationDate branch archive base employee id route docNo docDate docAuthor registered '+
  'serviceNumber serviceCode resourceChoice packageId sourceReceived sourceRevision geoTitle parcelTitle _reviewKey _defaultBasis').split(' '));
const workNumbers = new Set(('received start saved checked end rejected docAt idAt matchRow parcelRow geoVersion parcelVersion rejectStage').split(' '));
const workOther = new Set(['issuedOnce','cads','stageLog','cadChecks','match','parcelMatch','sourceNumber']);
const workPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const workInvalid = () => { throw new ApiError(400,'Карточка проверки содержит неподдерживаемые поля или значения.'); };
function workMatch(value) {
  if (value === null) return true;
  if (!workPlain(value) || typeof value.cad !== 'string') return false;
  return Object.entries(value).every(([k,v]) => {
    if (k==='names') return Array.isArray(v) && v.every(t=>typeof t==='string');
    if (k==='parts') return Array.isArray(v) && v.every(n=>Number.isSafeInteger(n)&&n>=0);
    return ['cad','act'].includes(k) && typeof v==='string';
  });
}
function workSnapshot(value, pub) {
  if (!workPlain(value) || Object.entries(value).some(([k,v])=> {
    if (workStrings.has(k)) return typeof v!=='string' && !(v===null && k==='sourceReceived');
    if (workNumbers.has(k)) return v!==null && (!Number.isSafeInteger(v) || v<0 || v>8640000000000);
    return !workOther.has(k);
  })) workInvalid();
  if ((value.packageId && !/^[a-f0-9]{64}$/.test(value.packageId)) || (value.serviceNumber && value.serviceNumber.length>320) || !Number.isSafeInteger(value.received) || typeof value.employee!=='string' || value.employee.length>90 ||
      !/^\d{1,15}$/.test(value.number) || !isDocumentDate(value.registered) ||
      !Array.isArray(value.cads) || value.cads.length>maxEvidence || !value.cads.every(s=>typeof s==='string' && s.length<=320) ||
      !Array.isArray(value.stageLog) || !value.stageLog.every(s=>exactKeys(s,['stage','at']) && [1,2,3].includes(s.stage) && Number.isSafeInteger(s.at)) ||
      (value.issuedOnce!==undefined&&typeof value.issuedOnce!=='boolean') ||
      (value.sourceNumber!=null && !(typeof value.sourceNumber==='string' || Number.isSafeInteger(value.sourceNumber))) ||
      (value.match!==undefined && !workMatch(value.match)) || (value.parcelMatch!==undefined && !workMatch(value.parcelMatch)) ||
      (value.cadChecks!==undefined && (!Array.isArray(value.cadChecks) || !value.cadChecks.every(c=>exactKeys(c,['cad','parcel','ksio','act']) &&
        typeof c.cad==='string' && typeof c.act==='string' && [true,false,null].includes(c.parcel) && [true,false,null].includes(c.ksio))))) workInvalid();
  const phase=value.rejected!=null?-1:value.end!=null?4:value.checked!=null?3:value.saved!=null?2:value.start!=null?1:0;
  if (phase!==pub.phase || (value.id||null)!==pub.caseNumber || (value.docNo||null)!==pub.documentNumber ||
      (value.docDate||null)!==pub.documentDate || new Date(value.received*1000).toISOString()!==pub.registeredAt ||
      ((phase===-1||phase===4)!==(pub.completedAt!==null)) ||
      (value.route && !workflows.has(value.route)) || (value.exampleId && !caseSources.has(value.exampleId))) workInvalid();
  return JSON.stringify(value);
}
function sameSnapshotField(a,b) {
  if(a===b)return true;
  if(!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(k=>Object.hasOwn(b,k) && sameSnapshotField(a[k],b[k]));
}
const caseMaterialFields=new Set(['packageId','serviceNumber','applicationDate']);
async function staffAliasNames(db) {
  const rows=await db.prepare(`SELECT a.name_key,r.name FROM dgp_staff_names a
    JOIN dgp_staff_roles r ON r.name_key=a.employee_id WHERE a.label<>r.name`).all();
  return new Map(rows.results.map(row=>[row.name_key,row.name]));
}
function currentStaffFields(snapshot,names) {
  for (const field of ['employee','docAuthor']) {
    const name=snapshot[field];
    if(typeof name==='string' && name)snapshot[field]=names.get(staffKey(name))||name;
  }
  return snapshot;
}
async function sameClosedInspection(db,before,after) {
  // Older records carry the name shown at the time of completion. Let the
  // same employee appear under a newer display name when attaching a file.
  if(before.employee!==after.employee || before.docAuthor!==after.docAuthor) {
    const names=await staffAliasNames(db);
    before=currentStaffFields({...before},names);
    after=currentStaffFields({...after},names);
  }
  const keys=new Set([...Object.keys(before),...Object.keys(after)]);
  return [...keys].every(k=>caseMaterialFields.has(k) || sameSnapshotField(before[k],after[k]));
}
async function validatePackageLink(db,bucket,who,previous,next) {
  if(previous?.serviceNumber && next.serviceNumber!==previous.serviceNumber)
    throw new ApiError(409,'Идентификатор mos.ru не соответствует текущей заявке.');
  if((previous?.packageId||'')===(next.packageId||''))return false;
  if(!next.packageId)throw new ApiError(409,'В карточке уже есть комплект файлов. Обновите карточку и повторите изменение.');
  if(next.serviceNumber!=null && typeof next.serviceNumber!=='string')throw new ApiError(400,'Проверьте входящий номер заявки.');
  if(previous?.applicationDate && previous.applicationDate!==next.applicationDate)
    throw new ApiError(409,'Дата текущей заявки уже сохранена.');
  if(!bucket)throw new ApiError(503,'Хранилище файлов заявок недоступно.');
  if(!await bucket.head(manifestKey(next.packageId)))throw new ApiError(409,'Сервер не нашёл загруженный комплект заявки.');
  return true;
}
const registrySeeds=new Map([
  ['archive-ws-01',101],['archive-ws-02',102],['archive-dr-03',103],['archive-dr-04',104],
  ['archive-el-05',105],['archive-el-06',106],['archive-ht-07',107],['archive-ht-08',108],['archive-ht-09',109]
]);
function registrySeed(check) {
  return registrySeeds.get(check.source)===check.localNumber?check.source:null;
}

// Import existing snapshots and early archive-only results in one transaction on first access.
// Old browsers sometimes saved unrelated records with the same local number, or several
// copies of the same initial example. Retain every archive entry and publish one working
// record per original example. A closed result takes priority over an idle seed copy.
async function prepareRegistry(db,env) {
  if(await db.prepare('SELECT version FROM dgp_registry_initializations WHERE version=1').first())return;
  if(!(await db.prepare('SELECT id FROM dgp_checks LIMIT 1').first())){
    await db.prepare('INSERT OR IGNORE INTO dgp_registry_initializations(version) VALUES(1)').run();
    return;
  }
  const catalog=env?.BUCKET?await env.BUCKET.get(examplePackageKey):null;
  const exampleNumbers=new Map(exampleServiceNumbers(env||{},catalog?(await catalog.json()).items:[])
    .map(x=>[x.exampleId,x.serviceNumber?.trim()||null]));
  const seedRows=Array.from(registrySeeds,()=>'(?,?,?)').join(',');
  const parameters=Array.from(registrySeeds,([key,num])=>[key,num,exampleNumbers.get(key)||null]).flat();
  await db.batch([db.prepare(`WITH seeds(name,num,service) AS (VALUES ${seedRows}),
    candidates AS (
      SELECT c.id,c.created_at,c.updated_at,c.work_snapshot IS NOT NULL AS has_snapshot,
        json_extract(c.payload,'$.localNumber') AS local_num,
        json_extract(c.payload,'$.caseNumber') AS case_no,
        lower(nullif(trim(json_extract(c.work_snapshot,'$.serviceNumber')),'')) AS service,
        CASE WHEN json_extract(c.payload,'$.completedAt') IS NOT NULL THEN 6
             WHEN json_extract(c.payload,'$.documentNumber') IS NOT NULL THEN 5
             ELSE json_extract(c.payload,'$.phase') END AS progress, s.name AS original_seed
      FROM dgp_checks c LEFT JOIN seeds s ON s.name=json_extract(c.payload,'$.source')
        AND s.num=json_extract(c.payload,'$.localNumber')
      WHERE NOT EXISTS(SELECT 1 FROM dgp_registry_initializations WHERE version=1)
    ), seed_services AS (
      SELECT name,lower(service) AS service FROM seeds WHERE service IS NOT NULL UNION
      SELECT original_seed,service FROM candidates WHERE original_seed IS NOT NULL AND service IS NOT NULL
    ), identities AS (
      SELECT *,coalesce(original_seed,(SELECT min(name) FROM seed_services x WHERE x.service=c.service)) AS seed
      FROM candidates c
    ), copies AS (
      SELECT *,row_number() OVER(PARTITION BY coalesce('seed/'||seed,'portal/'||service,'record/'||id)
        ORDER BY progress DESC,updated_at DESC,has_snapshot DESC,created_at,id) AS chosen,
        coalesce((SELECT s.num FROM seeds s WHERE s.name=c.seed),local_num) AS preferred
      FROM identities c
    ), numbers AS (
      SELECT *,row_number() OVER(PARTITION BY preferred ORDER BY (seed IS NOT NULL) DESC,created_at,id) AS for_num,
        row_number() OVER(PARTITION BY case_no ORDER BY progress DESC,created_at,id) AS for_case
      FROM copies WHERE chosen=1
    ), assigned AS (
      SELECT *,CASE WHEN for_num=1 AND (seed IS NOT NULL OR preferred NOT IN (SELECT num FROM seeds))
                    THEN preferred END AS kept FROM numbers
    )
    INSERT INTO dgp_registry(registry_number,record_id,seed,case_number)
    SELECT coalesce(kept,max(109,(SELECT coalesce(max(preferred),0) FROM assigned))
      +sum(CASE WHEN kept IS NULL THEN 1 ELSE 0 END) OVER(ORDER BY created_at,id)),id,seed,
      CASE WHEN for_case=1 THEN case_no END FROM assigned`).bind(...parameters),
    // A legacy winner can predate XML attachments. Preserve the portal number from another
    // stored copy of the same original even when the advanced snapshot has no XML field.
    db.prepare(`WITH seeds(name,num,service) AS (VALUES ${seedRows}),
      known AS (
        SELECT r.record_id,r.seed,coalesce(nullif(trim(json_extract(c.work_snapshot,'$.serviceNumber')),''),
          s.service,(SELECT nullif(trim(json_extract(p.work_snapshot,'$.serviceNumber')),'') FROM dgp_checks p
            WHERE json_extract(p.payload,'$.source')=s.name AND json_extract(p.payload,'$.localNumber')=s.num
            AND nullif(trim(json_extract(p.work_snapshot,'$.serviceNumber')),'') IS NOT NULL
            ORDER BY p.updated_at DESC,p.id LIMIT 1)) AS service
        FROM dgp_registry r JOIN dgp_checks c ON c.id=r.record_id LEFT JOIN seeds s ON s.name=r.seed
      )
      INSERT OR IGNORE INTO dgp_registry_service_numbers(service_number,record_id)
      SELECT service,coalesce('seed/'||seed,record_id) FROM known WHERE service IS NOT NULL AND
        NOT EXISTS(SELECT 1 FROM dgp_registry_initializations WHERE version=1)`).bind(...parameters),
    db.prepare('INSERT OR IGNORE INTO dgp_registry_initializations(version) VALUES(1)')]);
}

async function clearRegistry(db, env, who) {
  if (who.role !== staffAdmin) throw new ApiError(403, 'Очистить реестр может только администратор.');
  const count = await db.prepare('SELECT COUNT(*) AS n FROM dgp_registry').first();
  await db.batch([
    db.prepare('DELETE FROM dgp_registry_inactive'),
    db.prepare('DELETE FROM dgp_registry'),
    db.prepare('DELETE FROM dgp_registry_service_numbers'),
    db.prepare('DELETE FROM dgp_checks'),
    db.prepare('DELETE FROM dgp_journal_runs')
  ]);
  if (env.BUCKET) {
    let cursor;
    do {
      const page = await env.BUCKET.list({prefix:'private-applications/', cursor});
      if (page.objects.length) await env.BUCKET.delete(page.objects.map(obj => obj.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return { cleared: Number(count?.n || 0) };
}

async function listRegistry(db,params) {
  const size=params.get('limit')||'20', cursor=params.get('cursor')||'0';
  if(!/^[1-9]\d?$/.test(size)||Number(size)>50||!/^\d{1,15}$/.test(cursor))
    throw new ApiError(400,'Недопустимая страница реестра.');
  // Bound page bytes as well as row count: a case can have up to 1000 cadastral rows.
  const rows=(await db.prepare(`WITH page AS (
    SELECT r.registry_number,r.seed,c.id,c.payload,c.work_version,c.work_snapshot,i.marked_at FROM dgp_registry r
    LEFT JOIN dgp_registry_inactive i ON i.record_id=r.record_id
    JOIN dgp_checks c ON c.id=r.record_id WHERE r.registry_number>? ORDER BY r.registry_number LIMIT ?
  ), sizes AS (
    SELECT *,row_number() OVER(ORDER BY registry_number) AS pos,
      sum(length(CAST(payload AS BLOB))+coalesce(length(CAST(work_snapshot AS BLOB)),0)) OVER(ORDER BY registry_number) AS bytes
    FROM page
  )
    SELECT registry_number,seed,id,payload,work_version,work_snapshot,marked_at, EXISTS(
      SELECT 1 FROM dgp_registry x WHERE x.registry_number>sizes.registry_number) AS more
    FROM sizes WHERE pos=1 OR bytes<=1500000 ORDER BY registry_number`).bind(Number(cursor),Number(size)).all()).results;
  const staffNames=rows.some(r=>r.work_snapshot)?await staffAliasNames(db):null;
  const items=rows.map(r=>({id:r.id,registryNumber:r.registry_number,seed:r.seed,version:r.work_version,
    inactive:!!r.marked_at,inactiveAt:r.marked_at,
    check:JSON.parse(r.payload),snapshot:r.work_snapshot?currentStaffFields(Object.fromEntries(Object.entries(JSON.parse(r.work_snapshot))
      .filter(([k])=>workStrings.has(k)||workNumbers.has(k)||workOther.has(k))),staffNames):null}));
  return {items,nextCursor:rows.at(-1)?.more?String(items.at(-1).registryNumber):null};
}

function registerInspection(db,id,check) {
  const seed=registrySeed(check);
  // The shared registry number is assigned on the server. An empty registry starts at 1.
  // The case number is claimed separately, also on the server, so a cleared registry starts at YYYY/000001.
  return db.prepare(`INSERT INTO dgp_registry(registry_number,record_id,seed,case_number)
    SELECT coalesce((SELECT max(registry_number) FROM dgp_registry),0)+1,?,?,NULL
    WHERE NOT EXISTS(SELECT 1 FROM dgp_registry WHERE record_id=?)`)
    .bind(id,seed,id);
}

function claimSharedCaseNumber(db,id,caseNumber,version,revision) {
  const year=caseNumber.slice(0,4);
  // Empty year starts at 1. Inactive rows stay in dgp_registry and keep their numbers.
  return db.prepare(`UPDATE dgp_registry SET case_number=? || '/' || printf('%06d', (
      SELECT coalesce(max(CAST(substr(r2.case_number,6) AS INTEGER)),0)+1
      FROM dgp_registry r2 WHERE r2.case_number LIKE ?))
    WHERE record_id=? AND case_number IS NULL
    AND EXISTS(SELECT 1 FROM dgp_checks WHERE id=? AND work_version=? AND revision=?)`)
    .bind(year,year+'/%',id,id,version,revision);
}

function alignStoredCaseNumber(db,id,version) {
  return db.prepare(`UPDATE dgp_checks SET
      payload=json_set(payload,'$.caseNumber',r.case_number),
      work_snapshot=json_set(work_snapshot,'$.id',r.case_number)
    FROM dgp_registry r
    WHERE dgp_checks.id=? AND r.record_id=dgp_checks.id AND dgp_checks.work_version=?
      AND r.case_number IS NOT NULL AND dgp_checks.work_snapshot IS NOT NULL
      AND (json_extract(dgp_checks.payload,'$.caseNumber') IS NOT r.case_number
        OR json_extract(dgp_checks.work_snapshot,'$.id') IS NOT r.case_number)`)
    .bind(id,version);
}

function sameAssignedCase(storedSnapshot,storedPayload,requestSnapshot,requestPayload) {
  if(!storedSnapshot||!storedPayload)return false;
  let storedSnap,storedCheck,requestSnap,requestCheck;
  try{
    storedSnap=JSON.parse(storedSnapshot);storedCheck=JSON.parse(storedPayload);
    requestSnap=JSON.parse(requestSnapshot);requestCheck=JSON.parse(requestPayload);
  }catch{return false;}
  const assigned=storedSnap.id||null;
  if(!assigned||storedCheck.caseNumber!==assigned)return false;
  const without=(value,key)=>{const copy={...value};delete copy[key];return copy;};
  return sameSnapshotField(without(storedSnap,'id'),without(requestSnap,'id'))
    && sameSnapshotField(without(storedCheck,'caseNumber'),without(requestCheck,'caseNumber'));
}

async function canonicalRegistryConflict(db,seed) {
  const existing=seed && await db.prepare('SELECT record_id,registry_number FROM dgp_registry WHERE seed=?').bind(seed).first();
  return new ApiError(409,'Заявка уже есть в реестре. Откройте её актуальную карточку.',
    {code:'registryConflict',...(existing?{recordId:existing.record_id,registryNumber:existing.registry_number}:{})});
}

async function registryBatch(db,statements,seed) {
  try{return await db.batch(statements);}
  catch(error){
    const detail=String(error?.message)+' '+String(error?.cause?.message||'');
    if(detail.includes('dgp_registry.seed'))throw await canonicalRegistryConflict(db,seed);
    if(detail.includes('dgp_registry.case_number')||detail.includes('case_number'))throw new ApiError(409,
      'Этот номер дела уже занят. Обновите реестр и повторите регистрацию.',{code:'caseNumberConflict'});
    throw error;
  }
}

const caseWorkerRole = role => role==='Оператор'||role===staffStateOperator;
async function staffRoleByName(db, name) {
  if (!name) return null;
  const key=staffKey(name);
  const r=await db.prepare(`SELECT r.role,r.manage_state FROM dgp_staff_roles r
    WHERE r.name_key=? OR r.name_key=(SELECT employee_id FROM dgp_staff_names WHERE name_key=?)`).bind(key,key).first();
  if (!r) return null;
  return r.role==='Оператор' && r.manage_state ? staffStateOperator : r.role;
}
async function requireAssignableEmployee(db, name) {
  if (!name) return;
  if (!caseWorkerRole(await staffRoleByName(db, name)))
    throw new ApiError(403,'Выберите действующего оператора.');
}
function inspectionStarted(snapshot, check) {
  return snapshot?.start!=null || (Number.isInteger(check?.phase) && check.phase>0);
}
function adminPackageOnly(previous, next, storedCheck, nextCheck) {
  if (next?.rejected != null) return false;
  if (storedCheck && nextCheck && !sameSnapshotField(storedCheck, nextCheck)) return false;
  if (!previous) return !(next?.employee||'') && next?.start==null;
  if (staffKey(previous.employee||'')!==staffKey(next?.employee||'')) return false;
  const keys=new Set([...Object.keys(previous),...Object.keys(next)]);
  return [...keys].every(k=>caseMaterialFields.has(k) || sameSnapshotField(previous[k], next[k]));
}
async function requireCaseEditor(db,who,employee,allowSeniorReject=false,allowSeniorAssign=false) {
  if(!employee || employee==='Оператор · общий вход')return;
  const key=staffKey(employee);
  const r=await db.prepare(`SELECT role FROM dgp_staff_roles WHERE name_key=?
    OR name_key=(SELECT employee_id FROM dgp_staff_names WHERE name_key=?)`).bind(key,key).first();
  if(r?.role!=='Оператор')
    throw new ApiError(403,'Для этой заявки нужны права назначенного сотрудника.');
  if(!caseWorkerRole(who.role))
    throw new ApiError(403,'Для этой заявки нужны права назначенного сотрудника.');
  if(!(allowSeniorReject && who.role===staffStateOperator) && !(allowSeniorAssign && who.role===staffStateOperator)){
    const mine=await db.prepare('SELECT employee_id FROM dgp_staff_names WHERE name_key=?').bind(staffKey(who.name)).first();
    const assigned=await db.prepare('SELECT employee_id FROM dgp_staff_names WHERE name_key=?').bind(key).first();
    if((mine?.employee_id||staffKey(who.name))!==(assigned?.employee_id||key))
      throw new ApiError(403,'Оператор ведёт только свои заявки.');
  }
}

// Release only this card's claim, in the transaction that records its inactive status.
async function markRegistryInactive(db,who,id,base) {
  if(who.role!==staffStateOperator)throw new ApiError(403,'Для изменения состояния нужна специальная роль оператора.');
  if(!Number.isSafeInteger(base)||base<0)throw new ApiError(400,'Не указана версия заявки.');
  const stamp=new Date().toISOString();
  const [mark]=await db.batch([
    db.prepare(`INSERT INTO dgp_registry_inactive(record_id,base_version,marked_at,marked_by)
      SELECT c.id,?,?,? FROM dgp_checks c JOIN dgp_registry r ON r.record_id=c.id
      WHERE c.id=? AND c.work_version=? ON CONFLICT(record_id) DO NOTHING
      RETURNING marked_at`).bind(base,stamp,who.login,id,base),
    db.prepare(`UPDATE dgp_checks SET work_version=work_version+1,revision=revision+1,work_open=0,updated_at=?
      WHERE id=? AND work_version=? AND EXISTS(SELECT 1 FROM dgp_registry_inactive WHERE record_id=? AND base_version=?)`)
      .bind(stamp,id,base,id,base),
    db.prepare(`DELETE FROM dgp_registry_service_numbers
      WHERE record_id IN (SELECT coalesce('seed/'||seed,record_id) FROM dgp_registry WHERE record_id=? UNION SELECT ?)
      AND EXISTS(SELECT 1 FROM dgp_registry_inactive WHERE record_id=?)`).bind(id,id,id)
  ]);
  if(mark.results.length)return {id,version:base+1,inactive:true,inactiveAt:stamp};
  const row=await db.prepare(`SELECT c.work_version,i.marked_at FROM dgp_registry r JOIN dgp_checks c ON c.id=r.record_id
    LEFT JOIN dgp_registry_inactive i ON i.record_id=r.record_id WHERE r.record_id=?`).bind(id).first();
  if(!row)throw new ApiError(404,'Заявка не найдена.');
  if(!row.marked_at)throw new ApiError(409,'Заявка изменилась. Обновите реестр и повторите действие.',{code:'registryConflict',recordId:id});
  return {id,version:row.work_version,inactive:true,inactiveAt:row.marked_at};
}
async function saveInspection(request,db,env,who,id,shared=false) {
  if(!staffWriter(who.role))throw new ApiError(403,'Для сохранения нужна роль оператора или администратора.');
  const body=await parseBody(request,workSnapshotBytes);
  if(!workPlain(body)||!Number.isSafeInteger(body.base)||body.base<0||!uuidV4.test(body.writer)||
    !Number.isSafeInteger(body.sequence)||body.sequence<1||!/^[a-f0-9]{64}$/.test(body.proof||''))workInvalid();
  const projection=checkedPayload({revision:1,check:body.check}).payload,snapshot=workSnapshot(body.snapshot,body.check);
  if((body.snapshot.exampleId||'manual')!==body.check.source)workInvalid();
  const proof=await hash(body.proof),writer='device/'+body.writer,seed=registrySeed(body.check);
  const ownerName=body.snapshot.employee||'';
  const rejecting=body.snapshot.rejected!=null;
  const seniorReject=rejecting && who.role===staffStateOperator;
  if(rejecting && who.role!==staffStateOperator && who.role!=='Оператор')
    throw new ApiError(403,'Отклонить заявку может оператор или старший оператор.');
  if(who.role===staffAdmin && ownerName && body.base===0)
    throw new ApiError(403,'Администратор не назначает исполнителя.');
  if(ownerName) await requireAssignableEmployee(db, ownerName);
  if(ownerName && !seniorReject && who.role==='Оператор' && staffKey(ownerName)!==staffKey(who.name))
    throw new ApiError(403,'Оператор назначает только себя.');
  if(ownerName && !seniorReject && !caseWorkerRole(who.role) && who.role!==staffAdmin)
    throw new ApiError(403,'Назначает оператор или старший оператор.');
  const ownerKey=staffKey(ownerName);
  const owner=(await db.prepare('SELECT employee_id FROM dgp_staff_names WHERE name_key=?').bind(ownerKey).first())?.employee_id||ownerKey;
  const open=body.check.completedAt===null?1:0;
  const stamp=new Date().toISOString();
  const lookup=()=>db.prepare(`SELECT c.revision,c.edit_hash,c.work_version,c.work_sequence,c.work_writer,c.work_open,
    c.payload,c.work_snapshot,r.registry_number,r.case_number,r.seed,i.marked_at FROM dgp_checks c LEFT JOIN dgp_registry r ON r.record_id=c.id
    LEFT JOIN dgp_registry_inactive i ON i.record_id=c.id
    WHERE c.id=?`).bind(id).first();
  const ack=r=>({id,version:r.work_version,registryNumber:r.registry_number,caseNumber:r.case_number||null,sequence:body.sequence});
  const mismatch=()=>{throw new ApiError(409,'Заявка была изменена. Обновите карточку и повторите действие.',{code:'registryConflict',recordId:id});};
  function replay(r){
    if(r?.work_writer!==writer||r.edit_hash!==proof||r.work_sequence<body.sequence)return false;
    if(r.work_sequence===body.sequence && (r.work_snapshot!==snapshot||r.payload!==projection)
        && !sameAssignedCase(r.work_snapshot,r.payload,snapshot,projection))mismatch();
    return true;
  }
  let row=await lookup();
  // Old manual clients stored the operator-entered reference only in incoming.
  const numberOf=s=>(s?.serviceNumber?.trim()||(body.check.source==='manual'?s?.incoming?.trim():'')||'');
  const serviceNumber=numberOf(body.snapshot);
  if(!row){
    if(body.base!==0)mismatch();
    if(body.snapshot.packageId && !String(body.snapshot.object||'').trim() && who.role!==staffAdmin && who.role!==staffStateOperator)
      throw new ApiError(403,'Загружать заявки из файлов может администратор или старший оператор.');
    if(who.role===staffAdmin){
      if(!adminPackageOnly(null, body.snapshot, null, body.check) || rejecting)
        throw new ApiError(403,'Администратор не ведёт проверку заявки.');
    }else{
      if(rejecting && who.role==='Оператор')
        throw new ApiError(403,'Оператор отклоняет только свою заявку.');
      await requireCaseEditor(db,who,body.snapshot.employee,seniorReject,who.role===staffStateOperator);
    }
    await validatePackageLink(db,env.BUCKET,who,null,body.snapshot);
    if(body.snapshot.packageId)await assertResourceServiceCode(db,body.snapshot);
    if(serviceNumber)await assertServiceNumberAvailable(db,env,{serviceNumber,id,seed});
    const insert=db.prepare(`INSERT INTO dgp_checks
      (id,edit_hash,revision,created_at,updated_at,payload,work_owner,work_version,work_snapshot,work_writer,work_sequence,work_open)
      VALUES (?,?,1,?,?,?,?,1,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
      .bind(id,proof,stamp,stamp,projection,owner,snapshot,writer,body.sequence,open);
    await registryBatch(db,[insert,
      registerInspection(db,id,body.check),
      ...(body.check.caseNumber?[claimSharedCaseNumber(db,id,body.check.caseNumber,1,1),alignStoredCaseNumber(db,id,1)]:[]),
      ...(serviceNumber?[serviceNumberClaim(db,id,serviceNumber)]:[])],seed);
    row=await lookup();
  }
  if(!row)mismatch();
  if(row.marked_at)throw new ApiError(409,'Заявка неактивна. Откройте реестр для просмотра.',{code:'registryConflict',recordId:id});
  if(!row.registry_number)throw await canonicalRegistryConflict(db,seed);
  if(replay(row))return ack(row);
  const legacy=!row.work_writer?.startsWith('device/');
  const legacyWriter=legacy&&row.work_writer?.endsWith('|'+body.writer)&&row.work_version===body.base;
  if(!shared && row.edit_hash!==proof && !legacyWriter)
    throw new ApiError(403,'Откройте актуальную карточку в реестре.');
  const previous=row.work_snapshot?JSON.parse(row.work_snapshot):null,storedCheck=JSON.parse(row.payload);
  if(shared && !previous)throw new ApiError(409,'Для этой исторической проверки сохранился только результат. Доступен просмотр.');
  if(body.check.source!==storedCheck.source || body.check.registeredAt!==storedCheck.registeredAt
      || (previous?.id && previous.id!==body.snapshot.id))mismatch();
  const previousEmployee=previous?.employee||'';
  const employeeChanged=staffKey(previousEmployee)!==staffKey(ownerName);
  if(employeeChanged && inspectionStarted(previous, storedCheck))
    throw new ApiError(409,'Смена исполнителя недоступна после начала работы.');
  if(who.role===staffAdmin){
    if(!adminPackageOnly(previous, body.snapshot, storedCheck, body.check))
      throw new ApiError(403,'Администратор не ведёт проверку заявки.');
  }else{
    if(who.role==='Оператор' && employeeChanged && previousEmployee && staffKey(previousEmployee)!==staffKey(who.name))
      throw new ApiError(403,'Оператор назначает только себя.');
    if(rejecting && who.role==='Оператор' && !previousEmployee)
      throw new ApiError(403,'Оператор отклоняет только свою заявку.');
    const seniorAssign=who.role===staffStateOperator && employeeChanged && !inspectionStarted(previous, storedCheck);
    await requireCaseEditor(db,who,previousEmployee||body.snapshot.employee,seniorReject,seniorAssign);
  }
  const changedPackage=await validatePackageLink(db,env.BUCKET,who,previous,body.snapshot);
  const newService=serviceNumber && serviceNumber!==numberOf(previous);
  if(newService)await assertServiceNumberAvailable(db,env,{serviceNumber,id,seed:row.seed||seed});
  if(changedPackage && (previous?.docNo || storedCheck.documentNumber || body.snapshot.docNo || body.check.documentNumber))
    throw new ApiError(409,'После формирования заключения файлы заявки изменить нельзя.');
  if(storedCheck.completedAt){
    if(!sameSnapshotField(storedCheck,body.check))mismatch();
    if(previous){
      if(!changedPackage||!await sameClosedInspection(db,previous,body.snapshot))mismatch();
    }else if(!legacy)mismatch();
  }
  const sameWriter=row.work_writer===writer&&row.edit_hash===proof;
  if(row.work_version!==body.base && (shared || !sameWriter || changedPackage))mismatch();
  if(sameWriter && row.work_sequence>=body.sequence)mismatch();
  const save=db.prepare(`UPDATE dgp_checks SET edit_hash=?,revision=revision+1,updated_at=?,payload=?,work_owner=?,
    work_version=work_version+1,work_snapshot=?,work_writer=?,work_sequence=?,work_open=?
    WHERE id=? AND work_version=? AND revision=? RETURNING work_version`)
    .bind(proof,stamp,projection,owner,snapshot,writer,body.sequence,open,id,row.work_version,row.revision);
  // Claim the shared case number only if the corresponding snapshot can be committed at this version.
  const statements=[];
  if(body.check.caseNumber && !storedCheck.caseNumber){
    statements.push(claimSharedCaseNumber(db,id,body.check.caseNumber,row.work_version,row.revision));
  }
  const saveIndex=statements.length;
  statements.push(save);
  if(body.check.caseNumber)statements.push(alignStoredCaseNumber(db,id,row.work_version+1));
  if(newService)statements.push(serviceNumberClaim(db,id,serviceNumber));
  const result=await registryBatch(db,statements,seed);
  if(result[saveIndex].results.length){
    const saved=await lookup();
    return ack({...saved,work_version:result[saveIndex].results[0].work_version});
  }
  row=await lookup();
  if(replay(row))return ack(row);
  mismatch();
}

async function archivedResult(row,db) {
  const result=publicRow(row);
  if (!row.work_snapshot) return result;
  const snapshot=JSON.parse(row.work_snapshot);
  if(snapshot.packageId)result.materials={packageId:snapshot.packageId,serviceNumber:snapshot.serviceNumber||''};
  if(!result.check.completedAt && !result.check.documentNumber)return result;
  const fields=['incoming','serviceNumber','packageId','object','address','applicant','employee','rso','category','kind','basis',
    'actions','act','sheets','border','result','note','docAuthor','sourceRevision','geoTitle','parcelTitle','cads','cadChecks'];
  result.result=Object.fromEntries(fields.filter(key=>snapshot[key]!==undefined).map(key=>[key,snapshot[key]]));
  currentStaffFields(result.result,await staffAliasNames(db));
  return result;
}

const packagePrefix = '/api/application-packages/';
const packageSmallChunk = 4 * 1024 * 1024;
const packageChunkSize = 2 * packageSmallChunk;
// Up to 256 MiB of application content plus ZIP headers and UTF-8 file paths.
const packageMaxParts = 72;
const packageHex = /^[a-f0-9]{64}$/;
function chunkKey(id){return 'private-applications/chunks/'+id}
function manifestKey(id){return 'private-applications/packages/'+id+'.json'}
const examplePackageKey='private-applications/example-packages.json';
// This deployment starts without any linked historical application packages.
const originalApplications=[];
function exampleServiceNumbers(env,sourceItems){
 let numbers;
 try{numbers=JSON.parse(env.DGP_EXAMPLE_SERVICE_NUMBERS||'{}')}catch{}
 const linked=new Map(sourceItems.map(item=>[item.exampleId,item]));
 return originalApplications.flatMap(({exampleId})=>{
  const active=linked.get(exampleId);
  if(active)return [active];
  const serviceNumber=numbers?.[exampleId];
  return typeof serviceNumber==='string' && serviceNumber.trim() && serviceNumber.length<=320
    ?[{exampleId,serviceNumber}]:[];
 });
}
function duplicateServiceNumber(number='') {
 const label=number?'Единым номером обращения «'+number+'»':'данным Единым номером обращения';
 return new ApiError(409,'Заявка с '+label+' уже есть в Реестре.',{code:'duplicate_service_number'});
}
const registryServiceExpression=`coalesce(nullif(trim(json_extract(c.work_snapshot,'$.serviceNumber')),''),
  CASE WHEN json_extract(c.payload,'$.source')='manual' THEN nullif(trim(json_extract(c.work_snapshot,'$.incoming')),'') END)`;
function serviceNumberClaim(db,id,number) {
 // Included in the very same D1 batch as INSERT/UPDATE of the canonical case.
 // Conditional selection also protects failed optimistic writes from reserving a number.
 return db.prepare(`INSERT INTO dgp_registry_service_numbers(service_number,record_id)
   SELECT ${registryServiceExpression},coalesce('seed/' || r.seed,c.id)
   FROM dgp_checks c JOIN dgp_registry r ON r.record_id=c.id
   WHERE c.id=? AND ${registryServiceExpression} COLLATE NOCASE=?
     AND NOT EXISTS(SELECT 1 FROM dgp_registry_inactive i WHERE i.record_id=c.id)
   ON CONFLICT(record_id) DO UPDATE SET service_number=excluded.service_number`).bind(id,number.trim());
}
async function assertServiceNumberAvailable(db,env,{serviceNumber,id='',seed=null}) {
 const number=typeof serviceNumber==='string' && serviceNumber.trim();
 if(!number || number.length>320)throw new ApiError(400,'В XML должен быть указан Единый номер обращения (ServiceNumber).');
 if(id){
  const registered=await db.prepare('SELECT seed FROM dgp_registry WHERE record_id=?').bind(id).first();
  if(registered)seed=registered.seed;
 }
 const reserved=await db.prepare(`SELECT record_id FROM dgp_registry_service_numbers
   WHERE service_number=? AND record_id NOT IN (?,?) LIMIT 1`).bind(number,id,seed?'seed/'+seed:'').first();
 if(reserved)throw duplicateServiceNumber(number);
 const exists=await db.prepare(`SELECT r.record_id FROM dgp_checks c JOIN dgp_registry r ON r.record_id=c.id
   WHERE ${registryServiceExpression} COLLATE NOCASE=? AND c.id<>?
     AND NOT EXISTS(SELECT 1 FROM dgp_registry_inactive i WHERE i.record_id=c.id) LIMIT 1`)
   .bind(number,id).first();
 if(exists)throw duplicateServiceNumber(number);
 // Version 8 examples are present in the registry before anyone opens them.
 // Their portal numbers come from the private package catalogue, outside the public distribution.
 if(!env.BUCKET)throw new ApiError(503,'Справочник исходных заявок временно недоступен.');
 const originals=await env.BUCKET.get(examplePackageKey);
 const items=originals?(await originals.json()).items:[];
 const examples=exampleServiceNumbers(env,items);
 const original=seed && examples.find(x=>x.exampleId===seed)?.serviceNumber?.trim();
 if(original && original.toUpperCase()!==number.toUpperCase())throw new ApiError(409,'Единый номер обращения не совпадает с исходным XML этой заявки.');
 for(const other of examples.filter(x=>x.exampleId!==seed && x.serviceNumber?.trim().toUpperCase()===number.toUpperCase())){
  const inactive=await db.prepare(`SELECT 1 AS marked FROM dgp_registry r JOIN dgp_registry_inactive i ON i.record_id=r.record_id
    WHERE r.seed=?`).bind(other.exampleId).first();
  if(!inactive)throw duplicateServiceNumber(number);
 }
}
async function reserveOriginalServiceNumbers(env,items) {
 const db=staffDb(env);
 await prepareRegistry(db,env);
 const claims=[];
 for(const {exampleId,serviceNumber} of items){
  const record=await db.prepare(`SELECT r.record_id,i.marked_at FROM dgp_registry r
    LEFT JOIN dgp_registry_inactive i ON i.record_id=r.record_id WHERE r.seed=?`).bind(exampleId).first();
  if(record?.marked_at)continue;
  await assertServiceNumberAvailable(db,env,{serviceNumber,id:record?.record_id||'',seed:exampleId});
  const owner='seed/'+exampleId,number=serviceNumber.trim();
  // An immutable ZIP always owns this number, including a retry after an interrupted R2 update.
  claims.push(db.prepare(`INSERT INTO dgp_registry_service_numbers(service_number,record_id)
    SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM dgp_registry r JOIN dgp_registry_inactive i ON i.record_id=r.record_id WHERE r.seed=?)
    ON CONFLICT(record_id) DO NOTHING`).bind(number,owner,exampleId));
 }
 if(claims.length)await db.batch(claims);
 for(const {exampleId,serviceNumber} of items){
  const saved=await db.prepare(`SELECT (SELECT service_number FROM dgp_registry_service_numbers WHERE record_id=?) AS number,
    EXISTS(SELECT 1 FROM dgp_registry r JOIN dgp_registry_inactive i ON i.record_id=r.record_id WHERE r.seed=?) AS inactive`)
    .bind('seed/'+exampleId,exampleId).first();
  if(!saved.inactive && saved.number?.toUpperCase()!==serviceNumber.trim().toUpperCase())
    throw new ApiError(409,'Единый номер обращения уже зарегистрирован для этого исходного комплекта.');
 }
}
async function applicationPackages(request,env,url,origin){
 const actor=await staffSession(request,env);
 if(!env.BUCKET)throw new ApiError(503,'Хранилище файлов заявок недоступно.');
 const route=url.pathname.slice(packagePrefix.length),bucket=env.BUCKET;
 const writer=staffWriter(actor.role);
 if(request.method!=='GET'&&!writer)throw new ApiError(403,'Для загрузки нужна роль оператора или администратора.');
 if(route==='examples'){
  if(request.method==='GET'){
   const file=await bucket.get(examplePackageKey);
   const manifest=file?await file.json():{items:[]};
   manifest.items=exampleServiceNumbers(env,manifest.items);
   if(actor.role===staffAdmin)manifest.expected=originalApplications;
   return send(manifest,200,origin);
  }
  if(request.method==='PUT'){
   if(actor.role!==staffAdmin)throw new ApiError(403,'Комплекты примеров публикует администратор.');
   const {items}=await parseBody(request);
   if(!Array.isArray(items)||!items.length||items.length>50||new Set(items.map(x=>x?.exampleId)).size!==items.length ||
     !items.every(x=>x&&originalApplications.some(known=>known.exampleId===x.exampleId&&known.packageId===x.packageId)&&
      typeof x.serviceNumber==='string'&&x.serviceNumber.length<=320))
    throw new ApiError(400,'Проверьте состав комплектов.');
   for(const item of items)if(!await bucket.head(manifestKey(item.packageId)))throw new ApiError(409,'Один из комплектов не загружен.');
   await reserveOriginalServiceNumbers(env,items);
   for(let attempt=0;attempt<5;attempt++){
    const current=await bucket.get(examplePackageKey);
    const previous=current?(await current.json()).items:[];
    const merged=new Map(previous.map(v=>[v.exampleId,v]));
    for(const {exampleId,packageId,serviceNumber} of items)merged.set(exampleId,{exampleId,packageId,serviceNumber});
    const body=JSON.stringify({items:[...merged.values()].sort((a,b)=>a.exampleId.localeCompare(b.exampleId))});
    const onlyIf=current?{etagMatches:current.etag}:new Headers({'If-None-Match':'*'});
    if(await bucket.put(examplePackageKey,body,{onlyIf}))return send({count:merged.size},200,origin);
   }
   throw new ApiError(409,'Другой администратор обновляет комплекты. Повторите сохранение.');
  }
 }
 const match=/^(chunks|manifests|files)\/([a-f0-9]{64})$/.exec(route);
 if(!match)throw new ApiError(404,'Комплект заявки не найден.');
 const [,type,id]=match;
 if(type==='chunks'&&request.method==='PUT'){
  const size=Number(request.headers.get('Content-Length'));
  if(!Number.isInteger(size)||size<1||size>packageChunkSize||!request.body)throw new ApiError(413,'Неверный размер части ZIP.');
  const existing=await bucket.head(chunkKey(id));
  if(existing&&existing.size!==size)throw new ApiError(409,'Размер сохранённой части отличается.');
  if(!existing){
   // R2 validates the checksum as it writes, without buffering a complete package.
   await bucket.put(chunkKey(id),request.body,{sha256:id});
  }
  return send({size},200,origin);
 }
 if(type==='manifests'&&request.method==='PUT'){
  const {parts}=await parseBody(request,12288);
  if(Array.isArray(parts) && parts.length>packageMaxParts)throw new ApiError(413,'Лимит — 256 МБ на файл и комплект заявки.');
  if(!Array.isArray(parts)||!parts.length ||
    !parts.every((v,i)=>v&&packageHex.test(v.hash)&&Number.isInteger(v.size)&&v.size>0&&v.size<=packageChunkSize&&
      (parts.length===1 || ([packageSmallChunk,packageChunkSize].includes(parts[0].size) && (i===parts.length-1?v.size<=parts[0].size:v.size===parts[0].size)))))
   throw new ApiError(400,'Неверный состав ZIP.');
  if(parts.reduce((s,p)=>s+p.size,0)>packageMaxParts*packageSmallChunk)throw new ApiError(413,'Лимит — 256 МБ на файл и комплект заявки.');
  const canonical=parts.map(p=>p.size+':'+p.hash).join('\n');
  if(await hash(canonical)!==id)throw new ApiError(400,'Идентификатор комплекта не совпадает с составом.');
  if(!await bucket.head(manifestKey(id))){
   for(const part of parts)if((await bucket.head(chunkKey(part.hash)))?.size!==part.size)throw new ApiError(409,'Часть пакета ещё не загружена.');
   await bucket.put(manifestKey(id),JSON.stringify(parts.map(({hash,size})=>({hash,size}))));
  }
  return send({packageId:id},200,origin);
 }
 if(type==='files'&&request.method==='GET'){
  const file=await bucket.get(manifestKey(id));
  if(!file)throw new ApiError(404,'Файлы заявки отсутствуют в хранилище.');
  const parts=await file.json();
  const stream=streamBucketParts(bucket,parts,p=>chunkKey(p.hash));
  const headers=new Headers(send(null,200,origin).headers);
  headers.set('Content-Type','application/zip');headers.set('Content-Disposition','attachment; filename="application.zip"');
  headers.set('Content-Length',String(parts.reduce((s,p)=>s+p.size,0)));
  return new Response(stream,{headers});
 }
 throw new ApiError(405,'Метод для пакета заявки не поддерживается.');
}

const journalIntakeSources=new Set(['Добавить заявку','Загрузить заявки']);

function journalText(value,max=320) {
  if(value==null)return '';
  if(typeof value!=='string')throw new ApiError(400,'Некорректная запись журнала.');
  return value.slice(0,max);
}

function journalCount(value) {
  if(!Number.isSafeInteger(value)||value<0)throw new ApiError(400,'Некорректная запись журнала.');
  return value;
}

function nextJournalIntakeId(rows) {
  const used=new Set(rows.map(row=>String(row.id)));
  let max=0;
  for(const row of rows){
    let payload=null;
    try{payload=JSON.parse(row.payload)}catch{payload=null}
    if(payload?.intake===true){
      const n=Number(payload.id);
      if(Number.isSafeInteger(n)&&n>max)max=n;
    }
  }
  let next=max+1;
  while(used.has(String(next)))next++;
  return next;
}

async function saveJournalIntake(db,env,who,run) {
  if(Object.hasOwn(run,'id'))throw new ApiError(400,'Номер загрузки назначает сервер.');
  if(!journalIntakeSources.has(run.source))throw new ApiError(400,'Некорректная запись журнала.');
  const added=journalCount(run.added??0);
  const applications=Array.isArray(run.applications)?run.applications:[];
  if(applications.length>500)throw new ApiError(400,'Некорректная запись журнала.');
  const details=applications.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item))throw new ApiError(400,'Некорректная запись журнала.');
    return {number:journalText(item.number??'',80),incoming:journalText(item.incoming??'',320),resource:journalText(item.resource??'',100)};
  });
  const duplicates=Array.isArray(run.duplicates)?run.duplicates.map(value=>journalText(typeof value==='string'?value:String(value??''),320)):[];
  if(duplicates.length>500)throw new ApiError(400,'Некорректная запись журнала.');
  const error=run.error==null||run.error===''?'':journalText(typeof run.error==='string'?run.error:String(run.error),1000);
  await prepareRegistry(db,env);
  const counted=await db.prepare('SELECT COUNT(*) AS n FROM dgp_registry').first();
  const current=Number(counted?.n||0);
  const before=Math.max(0,current-added);
  for(let attempt=0;attempt<12;attempt++){
    const rows=(await db.prepare('SELECT id,payload FROM dgp_journal_runs').all()).results;
    const id=nextJournalIntakeId(rows);
    const payload={
      id,
      intake:true,
      started:Math.floor(Date.now()/1000),
      actor:who.name+' · '+who.login,
      actorName:who.name,
      actorLogin:who.login,
      method:'ручная загрузка',
      source:run.source,
      before,
      added,
      applications:details,
      duplicates,
      acceptedKits:added,
      duplicateKits:duplicates.length,
      error
    };
    try{
      await db.prepare('INSERT INTO dgp_journal_runs(id,created_at,actor,payload) VALUES(?,?,?,?)')
        .bind(String(id),new Date().toISOString(),payload.actor,JSON.stringify(payload)).run();
      return {ok:true,run:payload};
    }catch(err){
      const text=String(err?.message||'')+String(err?.constraint||'')+String(err?.cause?.message||'');
      if(!/unique|duplicate|dgp_journal_runs/i.test(text)||attempt===11)throw err;
    }
  }
  throw new ApiError(409,'Не удалось назначить номер загрузки.');
}

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigin(origin, url)) throw new ApiError(403, "Этот источник не может обращаться к архиву.");
  if (request.method === "OPTIONS") return send(null, 204, origin);
  if(url.pathname.startsWith(packagePrefix))return applicationPackages(request,env,url,origin);
  const materialsResponse=await handleSchemeMaterials(request,env); if(materialsResponse)return materialsResponse;
  if (url.pathname==='/api/staff'||url.pathname.startsWith('/api/staff/'))
    return staffRoutes(request,env,url,origin);
  if (url.pathname==='/api/resource-codes')
    return resourceCodeRoutes(request,env,origin);
  if (url.pathname==='/api/journal') {
    const who=await staffSession(request,env);
    if(!staffWriter(who.role)) throw new ApiError(403,'Журнал доступен оператору.');
    const db=staffDb(env);
    if(request.method==='GET'){
      const rows=(await db.prepare('SELECT payload FROM dgp_journal_runs ORDER BY created_at DESC, id DESC').all()).results;
      return send({runs:rows.map(row=>JSON.parse(row.payload)),archiveEvents:[]},200,origin);
    }
    if(request.method==='POST'){
      const run=await parseBody(request, 256*1024);
      if(run && typeof run==='object' && run.intake===true){
        return send(await saveJournalIntake(db,env,who,run),200,origin);
      }
      if(!run || typeof run!=='object' || !Number.isSafeInteger(run.id)) throw new ApiError(400,'Некорректная запись журнала.');
      await db.prepare('INSERT INTO dgp_journal_runs(id,created_at,actor,payload) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(String(run.id), new Date().toISOString(), who.name, JSON.stringify(run)).run();
      return send({ok:true},200,origin);
    }
    throw new ApiError(405,'Метод не поддерживается.');
  }
  if (url.pathname === "/" && request.method === "GET") return send({service: "Общий архив ИС ИЦМ", application: pagesOrigin + "/dgp1/"}, 200, origin);
  if (!env.DB) throw new ApiError(503, "Хранилище временно недоступно.");
  // A read immediately following another browser's successful write must use the primary.
  const db = typeof env.DB.withSession === "function" ? env.DB.withSession("first-primary") : env.DB;
  if (url.pathname === "/api/catalogs" || url.pathname.startsWith("/api/catalogs/"))
    return handleCatalog(request,env,db,url,origin);
  if (url.pathname === "/api/health" && request.method === "GET") {
    await db.prepare(`SELECT c.id,r.registry_number,n.service_number FROM dgp_checks c
      LEFT JOIN dgp_registry r ON r.record_id=c.id
      LEFT JOIN dgp_registry_service_numbers n ON n.record_id=c.id LIMIT 0`).all();
    await prepareStaffDirectory(env,db);
    await prepareResourceCodes(db);
    return send({status: "ok"}, 200, origin);
  }
  if(url.pathname==='/api/registry/clear' && request.method==='POST') {
    const who=await staffSession(request,env);
    await prepareRegistry(db,env);
    return send(await clearRegistry(db,env,who),200,origin);
  }
  if(url.pathname==='/api/registry/service-number' && request.method==='POST') {
    const who=await staffSession(request,env);
    if(!staffWriter(who.role))throw new ApiError(403,'Для добавления заявки нужны права оператора или администратора.');
    const {serviceNumber,id='',seed=null}=await parseBody(request);
    if((id!=='' && !uuidV4.test(id)) || (seed!==null && !originalApplications.some(x=>x.exampleId===seed)))
      throw new ApiError(400,'Некорректная ссылка на заявку.');
    await prepareRegistry(db,env);
    await assertServiceNumberAvailable(db,env,{serviceNumber,id,seed});
    return send({available:true},200,origin);
  }
  const inactive=/^\/api\/registry\/([^/]+)\/inactive$/.exec(url.pathname);
  if(inactive && uuidV4.test(inactive[1]) && request.method==='POST'){
    const who=await staffSession(request,env);
    await prepareRegistry(db,env);
    const {version}=await parseBody(request);
    return send(await markRegistryInactive(db,who,inactive[1],version),200,origin);
  }
  const target=/^\/api\/(records|checks|registry)\/([^/]+)$/.exec(url.pathname);
  if (!['/api/registry','/api/checks'].includes(url.pathname) && (!target || !uuidV4.test(target[2]))) throw new ApiError(404,'Запись не найдена.');
  const who=await staffSession(request,env);
  if(url.pathname==='/api/registry' && request.method==='GET'){
    await prepareRegistry(db,env);
    return send(await listRegistry(db,url.searchParams),200,origin);
  }
  if (url.pathname==='/api/checks' && request.method==='GET') return send(await listChecks(db,url.searchParams),200,origin);
  if (['records','registry'].includes(target?.[1]) && request.method==='PUT'){
    await prepareRegistry(db,env);
    return send(await saveInspection(request,db,env,who,target[2],target[1]==='registry'),200,origin);
  }
  if (target?.[1]==='checks' && request.method==='GET') {
    const row=await db.prepare('SELECT id,revision,created_at,updated_at,payload,work_snapshot FROM dgp_checks WHERE id=?').bind(target[2]).first();
    if (!row) throw new ApiError(404,'Проверка отсутствует.');
    return send(await archivedResult(row,db),200,origin);
  }
  throw new ApiError(405,'Метод не поддерживается.');
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if([error,error?.cause,error?.cause?.cause].some(e=>/dgp_registry_service_numbers|service_number/i.test(String(e?.message||'')+String(e?.constraint||''))))
        error=duplicateServiceNumber();
      const known = error instanceof ApiError;
      if (!known) console.error(error);
      return send({error: known ? error.message : "Общий архив временно недоступен.", ...(known ? error.extra : {})},
        known ? error.status : 503, request.headers.get("Origin"));
    }
  },
};

