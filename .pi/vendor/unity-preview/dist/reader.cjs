var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// <stdin>
var stdin_exports = {};
__export(stdin_exports, {
  ClassID: () => ClassID,
  ObjectReader: () => ObjectReader,
  decodeSprite: () => decodeSprite,
  encodePng: () => encodePng,
  initTexture: () => initTexture,
  load: () => load,
  readSerializedFile: () => readSerializedFile,
  readTexture2D: () => readTexture2D
});
module.exports = __toCommonJS(stdin_exports);

// node_modules/lzma1/lib/lz-window.js
var LzOutWindow = class {
  buffer = null;
  pos = 0;
  streamPos = 0;
  stream = null;
  windowSize = 0;
  // Private Go-style properties
  w = null;
  buf;
  constructor(writer = null, windowSize = 4096) {
    this.w = writer;
    this.stream = writer;
    this.windowSize = windowSize;
    this.buf = new Uint8Array(windowSize);
    this.buffer = this.buf;
    this.pos = 0;
    this.streamPos = 0;
  }
  /**
   * Copy a block of data from a previous position (LZ77-style)
   */
  copyBlock(distance, length) {
    if (!this.buffer)
      return;
    for (let i = 0; i < length; i++) {
      let sourcePos = this.pos - distance - 1;
      if (sourcePos < 0) {
        sourcePos += this.windowSize;
      }
      const byte = this.buffer[sourcePos];
      this.putByte(byte);
    }
  }
  /**
   * Put a single byte into the window
   */
  putByte(byte) {
    if (!this.buffer)
      return;
    this.buffer[this.pos] = byte;
    this.pos++;
    this.streamPos++;
    if (this.pos >= this.windowSize) {
      this.flush();
    }
  }
  /**
   * Get a byte from a relative position
   */
  getByte(relativePos) {
    if (!this.buffer)
      return 0;
    let pos = this.pos + relativePos;
    if (pos < 0) {
      pos += this.windowSize;
    } else if (pos >= this.windowSize) {
      pos -= this.windowSize;
    }
    return this.buffer[pos];
  }
  /**
   * Flush buffered data to output writer
   */
  flush() {
    if (this.w && this.buffer && this.pos > 0) {
      this.w.writeBytes(this.buffer, 0, this.pos);
      this.pos = 0;
    }
  }
  /**
   * Check if the window is empty
   */
  isEmpty() {
    return this.streamPos === 0;
  }
  /**
   * Reset the window
   */
  reset() {
    this.pos = 0;
    this.streamPos = 0;
    if (this.buffer) {
      this.buffer.fill(0);
    }
  }
};

// node_modules/lzma1/lib/range-decoder.js
var RangeDecoder = class {
  stream = null;
  code = 0;
  rrange = 0;
  /**
   * Set input stream for decoding
   */
  setStream(stream) {
    this.stream = stream;
  }
  /**
   * Initialize range decoder
   */
  init() {
    this.code = 0;
    this.rrange = -1;
    for (let i = 0; i < 5; ++i) {
      this.code = this.code << 8 | this.readFromStream();
    }
  }
  /**
   * Decode a single bit using probability model
   */
  decodeBit(probs, index) {
    let newBound, prob = probs[index];
    newBound = (this.rrange >>> 11) * prob;
    if ((this.code ^ -2147483648) < (newBound ^ -2147483648)) {
      this.rrange = newBound;
      probs[index] = prob + (2048 - prob >>> 5);
      if (!(this.rrange & -16777216)) {
        this.code = this.code << 8 | this.readFromStream();
        this.rrange <<= 8;
      }
      return 0;
    } else {
      this.rrange -= newBound;
      this.code -= newBound;
      probs[index] = prob - (prob >>> 5);
      if (!(this.rrange & -16777216)) {
        this.code = this.code << 8 | this.readFromStream();
        this.rrange <<= 8;
      }
      return 1;
    }
  }
  /**
   * Decode direct bits (without probability model)
   */
  decodeDirectBits(numTotalBits) {
    let result = 0;
    for (let i = numTotalBits; i != 0; i -= 1) {
      this.rrange >>>= 1;
      let t2 = this.code - this.rrange >>> 31;
      this.code -= this.rrange & t2 - 1;
      result = result << 1 | 1 - t2;
      if (!(this.rrange & -16777216)) {
        this.code = this.code << 8 | this.readFromStream();
        this.rrange <<= 8;
      }
    }
    return result;
  }
  /**
   * Get current code value (for compatibility)
   */
  get currentCode() {
    return this.code;
  }
  /**
   * Get current range value (for compatibility)
   */
  get currentRange() {
    return this.rrange;
  }
  /**
   * Read a single byte from the input stream
   */
  readFromStream() {
    if (!this.stream) {
      return 0;
    }
    return this.stream.readByte();
  }
};

// node_modules/lzma1/lib/utils.js
var INFINITY_PRICE = 268435455;
var _MAX_UINT32 = 4294967295;
var DICTIONARY_SIZE_THRESHOLD = 1073741823;
var kTopValue = 1 << 24;
var kNumBitModelTotalBits = 11;
var kBitModelTotal = 1 << kNumBitModelTotalBits;
var MATCH_DECODERS_SIZE = 192;
var REP_DECODERS_SIZE = 12;
var POS_DECODERS_SIZE = 114;
var LITERAL_DECODER_SIZE = 768;
var DEFAULT_WINDOW_SIZE = 4096;
var CHOICE_ARRAY_SIZE = 2;
var CRC32_TABLE = [
  0,
  1996959894,
  3993919788,
  2567524794,
  124634137,
  1886057615,
  3915621685,
  2657392035,
  249268274,
  2044508324,
  3772115230,
  2547177864,
  162941995,
  2125561021,
  3887607047,
  2428444049,
  498536548,
  1789927666,
  4089016648,
  2227061214,
  450548861,
  1843258603,
  4107580753,
  2211677639,
  325883990,
  1684777152,
  4251122042,
  2321926636,
  335633487,
  1661365465,
  4195302755,
  2366115317,
  997073096,
  1281953886,
  3579855332,
  2724688242,
  1006888145,
  1258607687,
  3524101629,
  2768942443,
  901097722,
  1119000684,
  3686517206,
  2898065728,
  853044451,
  1172266101,
  3705015759,
  2882616665,
  651767980,
  1373503546,
  3369554304,
  3218104598,
  565507253,
  1454621731,
  3485111705,
  3099436303,
  671266974,
  1594198024,
  3322730930,
  2970347812,
  795835527,
  1483230225,
  3244367275,
  3060149565,
  1994146192,
  31158534,
  2563907772,
  4023717930,
  1907459465,
  112637215,
  2680153253,
  3904427059,
  2013776290,
  251722036,
  2517215374,
  3775830040,
  2137656763,
  141376813,
  2439277719,
  3865271297,
  1802195444,
  476864866,
  2238001368,
  4066508878,
  1812370925,
  453092731,
  2181625025,
  4111451223,
  1706088902,
  314042704,
  2344532202,
  4240017532,
  1658658271,
  366619977,
  2362670323,
  4224994405,
  1303535960,
  984961486,
  2747007092,
  3569037538,
  1256170817,
  1037604311,
  2765210733,
  3554079995,
  1131014506,
  879679996,
  2909243462,
  3663771856,
  1141124467,
  855842277,
  2852801631,
  3708648649,
  1342533948,
  654459306,
  3188396048,
  3373015174,
  1466479909,
  544179635,
  3110523913,
  3462522015,
  1591671054,
  702138776,
  2966460450,
  3352799412,
  1504918807,
  783551873,
  3082640443,
  3233442989,
  3988292384,
  2596254646,
  62317068,
  1957810842,
  3939845945,
  2647816111,
  81470997,
  1943803523,
  3814918930,
  2489596804,
  225274430,
  2053790376,
  3826175755,
  2466906013,
  167816743,
  2097651377,
  4027552580,
  2265490386,
  503444072,
  1762050814,
  4150417245,
  2154129355,
  426522225,
  1852507879,
  4275313526,
  2312317920,
  282753626,
  1742555852,
  4189708143,
  2394877945,
  397917763,
  1622183637,
  3604390888,
  2714866558,
  953729732,
  1340076626,
  3518719985,
  2797360999,
  1068828381,
  1219638859,
  3624741850,
  2936675148,
  906185462,
  1090812512,
  3747672003,
  2825379669,
  829329135,
  1181335161,
  3412177804,
  3160834842,
  628085408,
  1382605366,
  3423369109,
  3138078467,
  570562233,
  1426400815,
  3317316542,
  2998733608,
  733239954,
  1555261956,
  3268935591,
  3050360625,
  752459403,
  1541320221,
  2607071920,
  3965973030,
  1969922972,
  40735498,
  2617837225,
  3943577151,
  1913087877,
  83908371,
  2512341634,
  3803740692,
  2075208622,
  213261112,
  2463272603,
  3855990285,
  2094854071,
  198958881,
  2262029012,
  4057260610,
  1759359992,
  534414190,
  2176718541,
  4139329115,
  1873836001,
  414664567,
  2282248934,
  4279200368,
  1711684554,
  285281116,
  2405801727,
  4167216745,
  1634467795,
  376229701,
  2685067896,
  3608007406,
  1308918612,
  956543938,
  2808555105,
  3495958263,
  1231636301,
  1047427035,
  2932959818,
  3654703836,
  1088359270,
  936918e3,
  2847714899,
  3736837829,
  1202900863,
  817233897,
  3183342108,
  3401237130,
  1404277552,
  615818150,
  3134207493,
  3453421203,
  1423857449,
  601450431,
  3009837614,
  3294710456,
  1567103746,
  711928724,
  3020668471,
  3272380065,
  1510334235,
  755167117
];
var PROB_PRICES = createProbPrices();
var G_FAST_POS = createFastPos();
function initArray(len, value = 0) {
  const array = [];
  array[len - 1] = void 0;
  if (value !== 0) {
    for (let i = 0; i < len; i++) {
      array[i] = value;
    }
  }
  return array;
}
function getBitPrice(probability, bit) {
  return PROB_PRICES[((probability - bit ^ -bit) & 2047) >>> 2];
}
function initBitModels(probs) {
  for (let i = probs.length - 1; i >= 0; --i) {
    probs[i] = 1024;
  }
}
function getLenToPosState(len) {
  len -= 2;
  if (len < 4) {
    return len;
  }
  return 3;
}
var STATE_UPDATE_CHAR_TABLE = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 4, 5];
function stateUpdateChar(index) {
  if (index >= 0 && index < STATE_UPDATE_CHAR_TABLE.length) {
    return STATE_UPDATE_CHAR_TABLE[index];
  }
  if (index < 4) {
    return 0;
  }
  if (index < 10) {
    return index - 3;
  }
  return index - 6;
}
function createBitTree(numBitLevels) {
  return {
    numBitLevels,
    models: initArray(1 << numBitLevels)
  };
}
function createProbPrices() {
  const probPrices = [];
  for (let i = 8; i >= 0; --i) {
    let start = 1 << 9 - i - 1;
    let end = 1 << 9 - i;
    for (let j = start; j < end; ++j) {
      probPrices[j] = (i << 6) + (end - j << 6 >>> 9 - i - 1);
    }
  }
  return probPrices;
}
function createFastPos() {
  const gFastPos = [0, 1];
  let c = 2;
  for (let slotFast = 2; slotFast < 22; ++slotFast) {
    let k = 1 << (slotFast >> 1) - 1;
    for (let j = 0; j < k; ++j, ++c) {
      gFastPos[c] = slotFast;
    }
  }
  return gFastPos;
}

// node_modules/lzma1/lib/decoder.js
var Decoder = class {
  rangeDecoder;
  outWindow;
  // Decoder state
  state = 0;
  rep0 = 0;
  rep1 = 0;
  rep2 = 0;
  rep3 = 0;
  prevByte = 0;
  nowPos64 = 0n;
  outSize = 0n;
  // Decoder configuration
  posStateMask = 0;
  dictSizeCheck = 0;
  // Probability models for different symbols
  matchDecoders = [];
  rep0LongDecoders = [];
  repDecoders = [];
  repG0Decoders = [];
  repG1Decoders = [];
  repG2Decoders = [];
  posDecoders = [];
  // Complex decoders
  literalDecoder;
  posSlotDecoders = [];
  lenDecoder;
  repLenDecoder;
  posAlignDecoder;
  // Alias for compatibility with LZMA class
  get literalCoder() {
    return this.literalDecoder;
  }
  constructor() {
    this.rangeDecoder = new RangeDecoder();
    this.outWindow = new LzOutWindow(null, DEFAULT_WINDOW_SIZE);
    this.matchDecoders = initArray(MATCH_DECODERS_SIZE);
    this.rep0LongDecoders = initArray(MATCH_DECODERS_SIZE);
    this.repDecoders = initArray(REP_DECODERS_SIZE);
    this.repG0Decoders = initArray(REP_DECODERS_SIZE);
    this.repG1Decoders = initArray(REP_DECODERS_SIZE);
    this.repG2Decoders = initArray(REP_DECODERS_SIZE);
    this.posDecoders = initArray(POS_DECODERS_SIZE);
    this.literalDecoder = {
      coders: [],
      numPrevBits: 0,
      numPosBits: 0,
      posMask: 0,
      init: () => this.initLiteralDecoder()
    };
    for (let i = 0; i < 4; i++) {
      this.posSlotDecoders[i] = createBitTree(6);
    }
    this.lenDecoder = this.createLenDecoder();
    this.repLenDecoder = this.createLenDecoder();
    this.posAlignDecoder = createBitTree(4);
  }
  /**
   * Read LZMA header, configure decoder, and prepare for decompression.
   */
  initDecompression(input, output) {
    const properties = [];
    for (let i = 0; i < 5; ++i) {
      const r2 = input.readByte();
      if (r2 === -1) {
        throw new Error("truncated input");
      }
      properties[i] = r2 << 24 >> 24;
    }
    if (!this.setDecoderProperties(properties)) {
      throw new Error("corrupted input");
    }
    let outSize;
    {
      let value = 0n;
      for (let i = 0; i < 8; i++) {
        const r2 = input.readByte();
        if (r2 === -1) {
          throw new Error("truncated input");
        }
        value += BigInt(r2 & 255) << BigInt(i * 8);
      }
      if (value === 0xffffffffffffffffn) {
        outSize = -1n;
      } else if (value > BigInt(_MAX_UINT32)) {
        outSize = -1n;
      } else {
        outSize = value;
      }
    }
    this.rangeDecoder.setStream(input);
    this.flush();
    this.outWindow.stream = null;
    this.outWindow.stream = output;
    this.init();
    this.state = 0;
    this.rep0 = 0;
    this.rep1 = 0;
    this.rep2 = 0;
    this.rep3 = 0;
    this.outSize = outSize;
    this.nowPos64 = 0n;
    this.prevByte = 0;
  }
  /**
   * Full decompression: read header, decode all chunks, flush and cleanup.
   */
  decompress(input, output) {
    this.initDecompression(input, output);
    while (true) {
      const result = this.codeOneChunk();
      if (result === -1) {
        throw new Error("corrupted input");
      }
      const isOutputComplete = this.outSize >= 0n && this.nowPos64 >= this.outSize;
      if (result || isOutputComplete) {
        this.flush();
        this.cleanup();
        return;
      }
    }
  }
  createLenDecoder() {
    const decoder = {
      choice: initArray(CHOICE_ARRAY_SIZE),
      lowCoder: [],
      midCoder: [],
      highCoder: createBitTree(8),
      numPosStates: 0
    };
    return decoder;
  }
  setDecoderProperties(properties) {
    if (properties.length < 5) {
      return false;
    }
    const lc = properties[0] % 9;
    const remainder = Math.floor(properties[0] / 9);
    const lp = remainder % 5;
    const pb = Math.floor(remainder / 5);
    if (pb > 4) {
      return false;
    }
    this.literalDecoder.numPrevBits = lc;
    this.literalDecoder.numPosBits = lp;
    this.literalDecoder.posMask = (1 << lp) - 1;
    this.posStateMask = (1 << pb) - 1;
    let dictSize = 0;
    for (let i = 0; i < 4; i++) {
      const unsignedByte = properties[1 + i] & 255;
      dictSize += unsignedByte << i * 8;
    }
    this.dictSizeCheck = Math.max(dictSize, 1);
    if (dictSize > 0) {
      this.outWindow.windowSize = Math.max(dictSize, 4096);
      this.outWindow.buffer = new Uint8Array(this.outWindow.windowSize);
    }
    const numStates = 1 << this.literalDecoder.numPrevBits + this.literalDecoder.numPosBits;
    this.literalDecoder.coders = [];
    for (let i = 0; i < numStates; i++) {
      this.literalDecoder.coders[i] = {
        decoders: initArray(LITERAL_DECODER_SIZE)
        // 0x300
      };
    }
    this.lenDecoder.numPosStates = 1 << pb;
    this.repLenDecoder.numPosStates = 1 << pb;
    this.lenDecoder.lowCoder = [];
    this.lenDecoder.midCoder = [];
    this.repLenDecoder.lowCoder = [];
    this.repLenDecoder.midCoder = [];
    for (let posState = 0; posState < 1 << pb; posState++) {
      this.lenDecoder.lowCoder[posState] = createBitTree(3);
      this.lenDecoder.midCoder[posState] = createBitTree(3);
      this.repLenDecoder.lowCoder[posState] = createBitTree(3);
      this.repLenDecoder.midCoder[posState] = createBitTree(3);
    }
    return true;
  }
  // Methods that modify decoder state
  copyBlock(len) {
    const outputWindow = this.outWindow;
    const distance = this.rep0;
    let pos = outputWindow.pos - distance - 1;
    if (pos < 0) {
      pos += outputWindow.windowSize;
    }
    for (; len != 0; len -= 1) {
      if (pos >= outputWindow.windowSize) {
        pos = 0;
      }
      outputWindow.buffer[outputWindow.pos] = outputWindow.buffer[pos];
      outputWindow.pos += 1;
      pos += 1;
      if (outputWindow.pos >= outputWindow.windowSize) {
        this.flush();
      }
    }
  }
  putByte(b) {
    this.outWindow.buffer[this.outWindow.pos] = b;
    this.outWindow.pos += 1;
    if (this.outWindow.pos >= this.outWindow.windowSize) {
      this.flush();
    }
  }
  getByte(distance) {
    const outputWindow = this.outWindow;
    let pos = outputWindow.pos - distance - 1;
    if (pos < 0) {
      pos += outputWindow.windowSize;
    }
    return outputWindow.buffer[pos];
  }
  getDecoder(pos, prevByte) {
    const positionMask = pos & this.literalDecoder.posMask;
    const prevBitsMask = (prevByte & 255) >>> 8 - this.literalDecoder.numPrevBits;
    const index = (positionMask << this.literalDecoder.numPrevBits) + prevBitsMask;
    return this.literalDecoder.coders[index];
  }
  initLiteralDecoder() {
    let numStates = 1 << this.literalDecoder.numPrevBits + this.literalDecoder.numPosBits;
    for (let i = 0; i < numStates; ++i) {
      for (let j = 0; j < this.literalDecoder.coders[i].decoders.length; j++) {
        this.literalDecoder.coders[i].decoders[j] = 1024;
      }
    }
  }
  init() {
    this.outWindow.streamPos = 0;
    this.outWindow.pos = 0;
    initBitModels(this.matchDecoders);
    initBitModels(this.rep0LongDecoders);
    initBitModels(this.repDecoders);
    initBitModels(this.repG0Decoders);
    initBitModels(this.repG1Decoders);
    initBitModels(this.repG2Decoders);
    initBitModels(this.posDecoders);
    this.initLiteralDecoder();
    for (let i = 0; i < 4; ++i) {
      initBitModels(this.posSlotDecoders[i].models);
    }
    this.initLenDecoder(this.lenDecoder);
    this.initLenDecoder(this.repLenDecoder);
    initBitModels(this.posAlignDecoder.models);
    this.initRangeDecoder();
  }
  initLenDecoder(decoder) {
    initBitModels(decoder.choice);
    for (let posState = 0; posState < decoder.numPosStates; ++posState) {
      initBitModels(decoder.lowCoder[posState].models);
      initBitModels(decoder.midCoder[posState].models);
    }
    initBitModels(decoder.highCoder.models);
  }
  outWindowReleaseStream() {
    this.flush();
    this.outWindow.stream = null;
  }
  decodeBit(probs, index) {
    return this.rangeDecoder.decodeBit(probs, index);
  }
  decodeDirectBits(numTotalBits) {
    return this.rangeDecoder.decodeDirectBits(numTotalBits);
  }
  initRangeDecoder() {
    this.rangeDecoder.init();
  }
  rangeBitTreeDecoder(bitTree) {
    let bitIndex, m = 1;
    for (bitIndex = bitTree.numBitLevels; bitIndex != 0; bitIndex -= 1) {
      m = (m << 1) + this.decodeBit(bitTree.models, m);
    }
    return m - (1 << bitTree.numBitLevels);
  }
  reverseDecode(models, startIndex, numBitLevels) {
    let symbol = 0;
    for (let bitIndex = 0, m = 1, bit; bitIndex < numBitLevels; ++bitIndex) {
      bit = this.decodeBit(models, startIndex + m);
      m <<= 1;
      m += bit;
      symbol |= bit << bitIndex;
    }
    return symbol;
  }
  reverseDecodeAlignDecoder() {
    let symbol = 0;
    for (let m = 1, bitIndex = 0, bit; bitIndex < this.posAlignDecoder.numBitLevels; ++bitIndex) {
      bit = this.decodeBit(this.posAlignDecoder.models, m);
      m <<= 1;
      m += bit;
      symbol |= bit << bitIndex;
    }
    return symbol;
  }
  // Update the placeholder implementations with actual logic
  decodeNormalWithRangeDecoder(decoder) {
    let symbol = 1;
    do {
      symbol = symbol << 1 | this.decodeBit(decoder.decoders, symbol);
    } while (symbol < 256);
    return symbol << 24 >> 24;
  }
  decodeWithMatchByteWithRangeDecoder(encoder, matchByte) {
    let bit, matchBit, symbol = 1;
    do {
      matchBit = matchByte >> 7 & 1;
      matchByte <<= 1;
      bit = this.decodeBit(encoder.decoders, (1 + matchBit << 8) + symbol);
      symbol = symbol << 1 | bit;
      if (matchBit != bit) {
        while (symbol < 256) {
          symbol = symbol << 1 | this.decodeBit(encoder.decoders, symbol);
        }
        break;
      }
    } while (symbol < 256);
    return symbol << 24 >> 24;
  }
  decodeLenWithRangeDecoder(decoder, posState) {
    if (!this.decodeBit(decoder.choice, 0)) {
      return this.rangeBitTreeDecoder(decoder.lowCoder[posState]);
    }
    let symbol = 8;
    if (!this.decodeBit(decoder.choice, 1)) {
      symbol += this.rangeBitTreeDecoder(decoder.midCoder[posState]);
    } else {
      symbol += 8 + this.rangeBitTreeDecoder(decoder.highCoder);
    }
    return symbol;
  }
  codeOneChunk() {
    let decoder2, distance, len, numDirectBits, positionSlot;
    let posState = Number(this.nowPos64 & 0xffffffffn) & this.posStateMask;
    if (!this.decodeBit(this.matchDecoders, (this.state << 4) + posState)) {
      decoder2 = this.getDecoder(Number(this.nowPos64 & 0xffffffffn), this.prevByte);
      if (this.state < 7) {
        this.prevByte = this.decodeNormalWithRangeDecoder(decoder2);
      } else {
        this.prevByte = this.decodeWithMatchByteWithRangeDecoder(decoder2, this.getByte(this.rep0));
      }
      this.putByte(this.prevByte);
      this.state = stateUpdateChar(this.state);
      this.nowPos64 += 1n;
    } else {
      if (this.decodeBit(this.repDecoders, this.state)) {
        len = 0;
        if (!this.decodeBit(this.repG0Decoders, this.state)) {
          if (!this.decodeBit(this.rep0LongDecoders, (this.state << 4) + posState)) {
            this.state = this.state < 7 ? 9 : 11;
            len = 1;
          }
        } else {
          if (!this.decodeBit(this.repG1Decoders, this.state)) {
            distance = this.rep1;
          } else {
            if (!this.decodeBit(this.repG2Decoders, this.state)) {
              distance = this.rep2;
            } else {
              distance = this.rep3;
              this.rep3 = this.rep2;
            }
            this.rep2 = this.rep1;
          }
          this.rep1 = this.rep0;
          this.rep0 = distance;
        }
        if (!len) {
          len = this.decodeLenWithRangeDecoder(this.repLenDecoder, posState) + 2;
          this.state = this.state < 7 ? 8 : 11;
        }
      } else {
        this.rep3 = this.rep2;
        this.rep2 = this.rep1;
        this.rep1 = this.rep0;
        len = 2 + this.decodeLenWithRangeDecoder(this.lenDecoder, posState);
        this.state = this.state < 7 ? 7 : 10;
        positionSlot = this.rangeBitTreeDecoder(this.posSlotDecoders[getLenToPosState(len)]);
        if (positionSlot >= 4) {
          numDirectBits = (positionSlot >> 1) - 1;
          this.rep0 = (2 | positionSlot & 1) << numDirectBits;
          if (positionSlot < 14) {
            this.rep0 += this.reverseDecode(this.posDecoders, this.rep0 - positionSlot - 1, numDirectBits);
          } else {
            this.rep0 += this.decodeDirectBits(numDirectBits - 4) << 4;
            this.rep0 += this.reverseDecodeAlignDecoder();
            if (this.rep0 < 0) {
              if (this.rep0 == -1) {
                return 1;
              }
              return -1;
            }
          }
        } else {
          this.rep0 = positionSlot;
        }
      }
      if (BigInt(this.rep0) >= this.nowPos64 || this.rep0 >= this.dictSizeCheck) {
        return -1;
      }
      this.copyBlock(len);
      this.nowPos64 += BigInt(len);
      this.prevByte = this.getByte(0);
    }
    return 0;
  }
  writeToOutput(buffer, data, offset, length) {
    buffer.writeBytes(data, offset, length);
  }
  flush() {
    const size = this.outWindow.pos - this.outWindow.streamPos;
    if (!size) {
      return;
    }
    if (this.outWindow.stream && this.outWindow.buffer) {
      this.outWindow.stream.writeBytes(this.outWindow.buffer, this.outWindow.streamPos, size);
    }
    if (this.outWindow.pos >= this.outWindow.windowSize) {
      this.outWindow.pos = 0;
    }
    this.outWindow.streamPos = this.outWindow.pos;
  }
  /**
   * Cleanup decoder resources
   */
  cleanup() {
    this.outWindow.stream = null;
    this.rangeDecoder.stream = null;
  }
};

// node_modules/lzma1/lib/len-coder.js
var LenEncoder = class {
  // Choice probability arrays for length range selection
  choice = initArray(2);
  // Low range coders (for lengths 2-9)
  lowCoder = [];
  // Mid range coders (for lengths 10-17)
  midCoder = [];
  // High range coder (for lengths 18+)
  highCoder = createBitTree(8);
  // Price optimization properties
  tableSize = 0;
  prices = [];
  counters = [];
  constructor() {
    for (let posState = 0; posState < 16; ++posState) {
      this.lowCoder[posState] = createBitTree(3);
      this.midCoder[posState] = createBitTree(3);
    }
  }
  /**
   * Initialize the encoder with specified number of position states
   */
  init(numPosStates) {
    initBitModels(this.choice);
    for (let posState = 0; posState < numPosStates; ++posState) {
      initBitModels(this.lowCoder[posState].models);
      initBitModels(this.midCoder[posState].models);
    }
    initBitModels(this.highCoder.models);
  }
  /**
   * Encode a length value using the provided range encoder
   */
  encode(symbol, posState, rangeEncoder) {
    if (symbol < 8) {
      rangeEncoder.encodeBit(this.choice, 0, 0);
      rangeEncoder.encodeBitTree(this.lowCoder[posState], symbol);
    } else {
      symbol -= 8;
      rangeEncoder.encodeBit(this.choice, 0, 1);
      if (symbol < 8) {
        rangeEncoder.encodeBit(this.choice, 1, 0);
        rangeEncoder.encodeBitTree(this.midCoder[posState], symbol);
      } else {
        rangeEncoder.encodeBit(this.choice, 1, 1);
        rangeEncoder.encodeBitTree(this.highCoder, symbol - 8);
      }
    }
  }
  /**
   * Encode with price table update
   */
  encodeWithUpdate(symbol, posState, rangeEncoder) {
    this.encode(symbol, posState, rangeEncoder);
    if (this.counters && (this.counters[posState] -= 1) == 0) {
      this.counters[posState] = this.tableSize;
    }
  }
  /**
   * Get price for encoding a symbol at the given position state
   */
  getPrice(symbol, posState) {
    return this.prices[posState * 272 + symbol];
  }
  /**
   * Initialize as a price table encoder
   */
  initPriceTable() {
    this.prices = [];
    this.counters = [];
  }
  /**
   * Set table size for price optimization
   */
  setTableSize(size) {
    this.tableSize = size;
  }
  /**
   * Set table size and update internal counters
   */
  setTableSizeAndInitCounters(size, numPosStates) {
    this.tableSize = size;
    if (this.counters) {
      for (let posState = 0; posState < numPosStates; ++posState) {
        this.counters[posState] = size;
      }
    }
  }
  /**
   * Get table size
   */
  getTableSize() {
    return this.tableSize;
  }
  /**
   * Update price tables for all position states
   */
  updateTables(numPosStates) {
    if (!this.prices || !this.counters) {
      this.initPriceTable();
    }
    for (let posState = 0; posState < numPosStates; ++posState) {
      this.setPrices(posState, this.tableSize, this.prices, 0);
      if (this.counters) {
        this.counters[posState] = this.tableSize;
      }
    }
  }
  // Private methods for internal state management
  /**
   * Calculate price for bit tree encoder
   */
  getBitTreePrice(encoder, symbol) {
    let bit, bitIndex, m = 1, price = 0;
    for (bitIndex = encoder.numBitLevels; bitIndex != 0; ) {
      bitIndex -= 1;
      bit = symbol >>> bitIndex & 1;
      price += this.getBitPrice(encoder.models[m], bit);
      m = (m << 1) + bit;
    }
    return price;
  }
  /**
   * Get price for a single bit
   */
  getBitPrice(prob, symbol) {
    return getBitPrice(prob, symbol);
  }
  /**
   * Set prices for all symbols in a position state range
   */
  setPrices(posState, numSymbols, prices, priceIndex) {
    const a0 = this.getBitPrice(this.choice[0], 0);
    const a1 = this.getBitPrice(this.choice[0], 1);
    const b0 = a1 + this.getBitPrice(this.choice[1], 0);
    const b1 = a1 + this.getBitPrice(this.choice[1], 1);
    let i = 0;
    const st = priceIndex + posState * 272;
    for (i = 0; i < 8; ++i) {
      if (i >= numSymbols)
        return;
      prices[st + i] = a0 + this.getBitTreePrice(this.lowCoder[posState], i);
    }
    for (; i < 16; ++i) {
      if (i >= numSymbols)
        return;
      prices[st + i] = b0 + this.getBitTreePrice(this.midCoder[posState], i - 8);
    }
    for (; i < numSymbols; ++i) {
      prices[st + i] = b1 + this.getBitTreePrice(this.highCoder, i - 8 - 8);
    }
  }
};

// node_modules/lzma1/lib/lit-coder.js
var LitSubCoder = class {
  coders;
  constructor() {
    this.coders = initArray(768, 1024);
  }
  /**
   * Decode normal literal symbol
   */
  decodeNormal(rd) {
    let symbol = 1;
    while (symbol < 256) {
      const i = rd.decodeBit(this.coders, symbol);
      symbol = symbol << 1 | i;
    }
    return symbol & 255;
  }
  /**
   * Decode literal symbol with match byte context
   */
  decodeWithMatchByte(rd, matchByte) {
    let uMatchByte = matchByte;
    let symbol = 1;
    while (symbol < 256) {
      const matchBit = uMatchByte >> 7 & 1;
      uMatchByte <<= 1;
      const bit = rd.decodeBit(this.coders, (1 + matchBit << 8) + symbol);
      symbol = symbol << 1 | bit;
      if (matchBit !== bit) {
        while (symbol < 256) {
          const i = rd.decodeBit(this.coders, symbol);
          symbol = symbol << 1 | i;
        }
        break;
      }
    }
    return symbol & 255;
  }
  /**
   * Encode literal symbol
   */
  encode(re, symbol) {
    let context = 1;
    for (let i = 7; i >= 0; i--) {
      const bit = symbol >> i & 1;
      re.encodeBit(this.coders, context, bit);
      context = context << 1 | bit;
    }
  }
  /**
   * Encode literal symbol with match byte context
   */
  encodeMatched(re, matchByte, symbol) {
    let uMatchByte = matchByte;
    let context = 1;
    let same = true;
    for (let i = 7; i >= 0; i--) {
      const bit = symbol >> i & 1;
      let state = context;
      if (same) {
        const matchBit = uMatchByte >> i & 1;
        state += 1 + matchBit << 8;
        same = matchBit === bit;
      }
      re.encodeBit(this.coders, state, bit);
      context = context << 1 | bit;
    }
  }
  /**
   * Get price for encoding literal symbol
   */
  getPrice(matchMode, matchByte, symbol) {
    let uMatchByte = matchByte;
    let price = 0;
    let context = 1;
    let i = 7;
    if (matchMode) {
      while (i >= 0) {
        const matchBit = uMatchByte >> i & 1;
        const bit = symbol >> i & 1;
        price += getBitPrice(this.coders[1 + matchBit << 8 + context], bit);
        context = context << 1 | bit;
        if (matchBit !== bit) {
          i--;
          break;
        }
        i--;
      }
    }
    while (i >= 0) {
      const bit = symbol >> i & 1;
      price += getBitPrice(this.coders[context], bit);
      context = context << 1 | bit;
      i--;
    }
    return price;
  }
  /**
   * Reset coder to initial state
   */
  reset() {
    this.coders.fill(1024);
  }
  /**
   * Get decoders array (for compatibility with LiteralDecoderEncoder2)
   */
  get decoders() {
    return this.coders;
  }
};
var LitCoder = class {
  _coders;
  _numPrevBits;
  _posMask;
  constructor(numPosBits, numPrevBits) {
    const numStates = 1 << numPrevBits + numPosBits;
    this._coders = [];
    this._numPrevBits = numPrevBits;
    this._posMask = (1 << numPosBits) - 1;
    for (let i = 0; i < numStates; i++) {
      this._coders[i] = new LitSubCoder();
    }
  }
  /**
   * Get sub-coder for position and previous byte
   */
  getSubCoder(pos, prevByte) {
    return this._coders[((pos & this._posMask) << this._numPrevBits) + (prevByte >> 8 - this._numPrevBits)];
  }
  /**
   * Reset all sub-coders
   */
  reset() {
    this._coders.forEach((coder) => coder.reset());
  }
  /**
   * Get number of previous bits (for compatibility)
   */
  get numPrevBits() {
    return this._numPrevBits;
  }
  /**
   * Get number of position bits (for compatibility)
   */
  get numPosBits() {
    return Math.log2(this._posMask + 1);
  }
  /**
   * Get position mask (for compatibility)
   */
  get posMask() {
    return this._posMask;
  }
  /**
   * Get coders array (for compatibility)
   */
  get coders() {
    return this._coders;
  }
};

// node_modules/lzma1/lib/match-finder.js
var BinTreeMatchFinder = class {
  // Input window fields
  _posLimit = 0;
  _bufferBase = new Uint8Array(0);
  _pos = 0;
  _streamPos = 0;
  _streamEndWasReached = 0;
  _bufferOffset = 0;
  _blockSize = 0;
  _keepSizeBefore = 0;
  _keepSizeAfter = 0;
  _pointerToLastSafePosition = 0;
  _stream = null;
  // Hash and tree fields
  HASH_ARRAY = true;
  kNumHashDirectBytes = 0;
  kMinMatchCheck = 4;
  kFixHashSize = 66560;
  _hashMask = 0;
  _hashSizeSum = 0;
  _hash = new Int32Array(0);
  _cyclicBufferSize = 0;
  _cyclicBufferPos = 0;
  _son = new Int32Array(0);
  _matchMaxLen = 0;
  _cutValue = 255;
  // --- LzInWindow methods ---
  getIndexByte(index) {
    return this._bufferBase[this._bufferOffset + this._pos + index];
  }
  getMatchLen(index, distance, limit2) {
    if (this._streamEndWasReached) {
      if (this._pos + index + limit2 > this._streamPos) {
        limit2 = this._streamPos - (this._pos + index);
      }
    }
    ++distance;
    let i;
    const pby = this._bufferOffset + this._pos + index;
    for (i = 0; i < limit2 && this._bufferBase[pby + i] == this._bufferBase[pby + i - distance]; ++i)
      ;
    return i;
  }
  getNumAvailableBytes() {
    return this._streamPos - this._pos;
  }
  moveBlock() {
    let offset = this._bufferOffset + this._pos - this._keepSizeBefore;
    if (offset > 0) {
      --offset;
    }
    const numBytes = this._bufferOffset + this._streamPos - offset;
    this._bufferBase.copyWithin(0, offset, offset + numBytes);
    this._bufferOffset -= offset;
  }
  movePosInWindow() {
    this._pos += 1;
    if (this._pos > this._posLimit) {
      const pointerToPosition = this._bufferOffset + this._pos;
      if (pointerToPosition > this._pointerToLastSafePosition) {
        this.moveBlock();
      }
      this.readBlock();
    }
  }
  readBlock() {
    if (this._streamEndWasReached) {
      return;
    }
    while (true) {
      const size = -this._bufferOffset + this._blockSize - this._streamPos;
      if (!size) {
        return;
      }
      const bytesRead = this.readFromStream(this._bufferOffset + this._streamPos, size);
      if (bytesRead == -1) {
        this._posLimit = this._streamPos;
        const pointerToPosition = this._bufferOffset + this._posLimit;
        if (pointerToPosition > this._pointerToLastSafePosition) {
          this._posLimit = this._pointerToLastSafePosition - this._bufferOffset;
        }
        this._streamEndWasReached = 1;
        return;
      }
      this._streamPos += bytesRead;
      if (this._streamPos >= this._pos + this._keepSizeAfter) {
        this._posLimit = this._streamPos - this._keepSizeAfter;
      }
    }
  }
  reduceOffsets(subValue) {
    this._bufferOffset += subValue;
    this._posLimit -= subValue;
    this._pos -= subValue;
    this._streamPos -= subValue;
  }
  readFromStream(off, len) {
    const stream = this._stream;
    const buffer = this._bufferBase;
    return stream.readBytes(buffer, off, len);
  }
  // --- Match finder configuration methods ---
  createBuffers(keepSizeBefore, keepSizeAfter, keepSizeReserv) {
    this._keepSizeBefore = keepSizeBefore;
    this._keepSizeAfter = keepSizeAfter;
    const blockSize = keepSizeBefore + keepSizeAfter + keepSizeReserv;
    if (this._blockSize != blockSize) {
      this._bufferBase = new Uint8Array(blockSize);
      this._blockSize = blockSize;
    }
    this._pointerToLastSafePosition = this._blockSize - keepSizeAfter;
  }
  create(dictionarySize, numFastBytes, keepAddBufferBefore, keepAddBufferAfter) {
    if (dictionarySize < DICTIONARY_SIZE_THRESHOLD) {
      this._cutValue = 16 + (numFastBytes >> 1);
      const windowReservSize = ~~((dictionarySize + keepAddBufferBefore + numFastBytes + keepAddBufferAfter) / 2) + 256;
      this.createBuffers(dictionarySize + keepAddBufferBefore, numFastBytes + keepAddBufferAfter, windowReservSize);
      this._matchMaxLen = numFastBytes;
      const cyclicBufferSize = dictionarySize + 1;
      if (this._cyclicBufferSize !== cyclicBufferSize) {
        this._cyclicBufferSize = cyclicBufferSize;
        this._son = new Int32Array(cyclicBufferSize * 2);
      }
      let hs = 65536;
      if (this.HASH_ARRAY) {
        hs = dictionarySize - 1;
        hs |= hs >> 1;
        hs |= hs >> 2;
        hs |= hs >> 4;
        hs |= hs >> 8;
        hs >>= 1;
        hs |= 65535;
        if (hs > 16777216) {
          hs >>= 1;
        }
        this._hashMask = hs;
        hs += 1;
        const finalHashSizeSum = hs + this.kFixHashSize;
        if (finalHashSizeSum !== this._hashSizeSum) {
          this._hashSizeSum = finalHashSizeSum;
          this._hash = new Int32Array(finalHashSizeSum);
        }
      } else {
        if (hs !== this._hashSizeSum) {
          this._hashSizeSum = hs;
          this._hash = new Int32Array(hs);
        }
      }
    }
  }
  // --- Match finding methods ---
  getMatches(distances) {
    let count2, cur, curMatch, curMatch2, curMatch3, cyclicPos, delta, hash2Value, hash3Value, hashValue, len, len0, len1, lenLimit, matchMinPos, maxLen, offset, pby1, ptr0, ptr1, temp;
    if (this._pos + this._matchMaxLen <= this._streamPos) {
      lenLimit = this._matchMaxLen;
    } else {
      lenLimit = this._streamPos - this._pos;
      if (lenLimit < this.kMinMatchCheck) {
        this.movePos();
        return 0;
      }
    }
    offset = 0;
    matchMinPos = this._pos > this._cyclicBufferSize ? this._pos - this._cyclicBufferSize : 0;
    cur = this._bufferOffset + this._pos;
    maxLen = 1;
    hash2Value = 0;
    hash3Value = 0;
    if (this.HASH_ARRAY) {
      temp = CRC32_TABLE[this._bufferBase[cur]] ^ this._bufferBase[cur + 1];
      hash2Value = temp & 1023;
      temp ^= this._bufferBase[cur + 2] << 8;
      hash3Value = temp & 65535;
      hashValue = (temp ^ CRC32_TABLE[this._bufferBase[cur + 3]] << 5) & this._hashMask;
    } else {
      hashValue = this._bufferBase[cur] ^ this._bufferBase[cur + 1] << 8;
    }
    curMatch = this._hash[this.kFixHashSize + hashValue] || 0;
    if (this.HASH_ARRAY) {
      curMatch2 = this._hash[hash2Value] || 0;
      curMatch3 = this._hash[1024 + hash3Value] || 0;
      this._hash[hash2Value] = this._pos;
      this._hash[1024 + hash3Value] = this._pos;
      if (curMatch2 > matchMinPos) {
        if (this._bufferBase[this._bufferOffset + curMatch2] == this._bufferBase[cur]) {
          distances[offset++] = maxLen = 2;
          distances[offset++] = this._pos - curMatch2 - 1;
        }
      }
      if (curMatch3 > matchMinPos) {
        if (this._bufferBase[this._bufferOffset + curMatch3] == this._bufferBase[cur]) {
          if (curMatch3 == curMatch2) {
            offset -= 2;
          }
          distances[offset++] = maxLen = 3;
          distances[offset++] = this._pos - curMatch3 - 1;
          curMatch2 = curMatch3;
        }
      }
      if (offset != 0 && curMatch2 == curMatch) {
        offset -= 2;
        maxLen = 1;
      }
    }
    this._hash[this.kFixHashSize + hashValue] = this._pos;
    ptr0 = (this._cyclicBufferPos << 1) + 1;
    ptr1 = this._cyclicBufferPos << 1;
    len0 = len1 = this.kNumHashDirectBytes;
    if (this.kNumHashDirectBytes != 0) {
      if (curMatch > matchMinPos) {
        if (this._bufferBase[this._bufferOffset + curMatch + this.kNumHashDirectBytes] != this._bufferBase[cur + this.kNumHashDirectBytes]) {
          distances[offset++] = maxLen = this.kNumHashDirectBytes;
          distances[offset++] = this._pos - curMatch - 1;
        }
      }
    }
    count2 = this._cutValue;
    while (1) {
      if (curMatch <= matchMinPos || count2 == 0) {
        count2 -= 1;
        this._son[ptr0] = this._son[ptr1] = 0;
        break;
      }
      delta = this._pos - curMatch;
      cyclicPos = (delta <= this._cyclicBufferPos ? this._cyclicBufferPos - delta : this._cyclicBufferPos - delta + this._cyclicBufferSize) << 1;
      pby1 = this._bufferOffset + curMatch;
      len = len0 < len1 ? len0 : len1;
      if (this._bufferBase[pby1 + len] == this._bufferBase[cur + len]) {
        while ((len += 1) != lenLimit) {
          if (this._bufferBase[pby1 + len] != this._bufferBase[cur + len]) {
            break;
          }
        }
        if (maxLen < len) {
          distances[offset++] = maxLen = len;
          distances[offset++] = delta - 1;
          if (len == lenLimit) {
            this._son[ptr1] = this._son[cyclicPos];
            this._son[ptr0] = this._son[cyclicPos + 1];
            break;
          }
        }
      }
      if (this._bufferBase[pby1 + len] < this._bufferBase[cur + len]) {
        this._son[ptr1] = curMatch;
        ptr1 = cyclicPos + 1;
        curMatch = this._son[ptr1];
        len1 = len;
      } else {
        this._son[ptr0] = curMatch;
        ptr0 = cyclicPos;
        curMatch = this._son[ptr0];
        len0 = len;
      }
    }
    this.movePos();
    return offset;
  }
  skip(num) {
    let count2, cur, curMatch, cyclicPos, delta, hash2Value, hash3Value, hashValue, len, len0, len1, lenLimit, matchMinPos, pby1, ptr0, ptr1, temp;
    do {
      if (this._pos + this._matchMaxLen <= this._streamPos) {
        lenLimit = this._matchMaxLen;
      } else {
        lenLimit = this._streamPos - this._pos;
        if (lenLimit < this.kMinMatchCheck) {
          this.movePos();
          continue;
        }
      }
      matchMinPos = this._pos > this._cyclicBufferSize ? this._pos - this._cyclicBufferSize : 0;
      cur = this._bufferOffset + this._pos;
      if (this.HASH_ARRAY) {
        temp = CRC32_TABLE[this._bufferBase[cur]] ^ this._bufferBase[cur + 1];
        hash2Value = temp & 1023;
        this._hash[hash2Value] = this._pos;
        temp ^= this._bufferBase[cur + 2] << 8;
        hash3Value = temp & 65535;
        this._hash[1024 + hash3Value] = this._pos;
        hashValue = (temp ^ CRC32_TABLE[this._bufferBase[cur + 3]] << 5) & this._hashMask;
      } else {
        hashValue = this._bufferBase[cur] ^ this._bufferBase[cur + 1] << 8;
      }
      curMatch = this._hash[this.kFixHashSize + hashValue];
      this._hash[this.kFixHashSize + hashValue] = this._pos;
      ptr0 = (this._cyclicBufferPos << 1) + 1;
      ptr1 = this._cyclicBufferPos << 1;
      len0 = len1 = this.kNumHashDirectBytes;
      count2 = this._cutValue;
      while (1) {
        if (curMatch <= matchMinPos || count2 == 0) {
          count2 -= 1;
          this._son[ptr0] = this._son[ptr1] = 0;
          break;
        }
        delta = this._pos - curMatch;
        cyclicPos = (delta <= this._cyclicBufferPos ? this._cyclicBufferPos - delta : this._cyclicBufferPos - delta + this._cyclicBufferSize) << 1;
        pby1 = this._bufferOffset + curMatch;
        len = len0 < len1 ? len0 : len1;
        if (this._bufferBase[pby1 + len] == this._bufferBase[cur + len]) {
          while ((len += 1) != lenLimit) {
            if (this._bufferBase[pby1 + len] != this._bufferBase[cur + len]) {
              break;
            }
          }
          if (len == lenLimit) {
            this._son[ptr1] = this._son[cyclicPos];
            this._son[ptr0] = this._son[cyclicPos + 1];
            break;
          }
        }
        if (this._bufferBase[pby1 + len] < this._bufferBase[cur + len]) {
          this._son[ptr1] = curMatch;
          ptr1 = cyclicPos + 1;
          curMatch = this._son[ptr1];
          len1 = len;
        } else {
          this._son[ptr0] = curMatch;
          ptr0 = cyclicPos;
          curMatch = this._son[ptr0];
          len0 = len;
        }
      }
      this.movePos();
    } while ((num -= 1) != 0);
  }
  movePos() {
    if ((this._cyclicBufferPos += 1) >= this._cyclicBufferSize) {
      this._cyclicBufferPos = 0;
    }
    this.movePosInWindow();
    if (this._pos == DICTIONARY_SIZE_THRESHOLD) {
      const subValue = this._pos - this._cyclicBufferSize;
      this.normalizeLinks(this._son, this._cyclicBufferSize * 2, subValue);
      this.normalizeLinks(this._hash, this._hashSizeSum, subValue);
      this.reduceOffsets(subValue);
    }
  }
  init() {
    this._bufferOffset = 0;
    this._pos = 0;
    this._streamPos = 0;
    this._streamEndWasReached = 0;
    this.readBlock();
    this._cyclicBufferPos = 0;
    this.reduceOffsets(-1);
  }
  /**
   * This is only called after reading one whole gigabyte.
   */
  normalizeLinks(items, numItems, subValue) {
    for (let i = 0; i < numItems; ++i) {
      let value = items[i];
      if (value <= subValue) {
        value = 0;
      } else {
        value -= subValue;
      }
      items[i] = value;
    }
  }
  setType(numHashBytes) {
    this.HASH_ARRAY = numHashBytes > 2;
    if (this.HASH_ARRAY) {
      this.kNumHashDirectBytes = 0;
      this.kMinMatchCheck = 4;
      this.kFixHashSize = 66560;
    } else {
      this.kNumHashDirectBytes = 2;
      this.kMinMatchCheck = 3;
      this.kFixHashSize = 0;
    }
  }
};

// node_modules/lzma1/lib/encoder.js
var bitTreePriceCache = /* @__PURE__ */ new Map();
function getDirectBitsPrice(numBits) {
  return numBits << 6;
}
function getBitTreePrice(bitTree, symbol) {
  const cacheKey = bitTree.numBitLevels << 16 | symbol;
  if (bitTreePriceCache.has(cacheKey)) {
    return bitTreePriceCache.get(cacheKey);
  }
  let price = 0;
  let modelIndex = 1;
  for (let bitIndex = bitTree.numBitLevels; bitIndex > 0; bitIndex--) {
    const bit = symbol >>> bitIndex - 1 & 1;
    price += getBitPrice(bitTree.models[modelIndex], bit);
    modelIndex = (modelIndex << 1) + bit;
  }
  if (bitTreePriceCache.size < 1e4) {
    bitTreePriceCache.set(cacheKey, price);
  }
  return price;
}
var EncoderState = class {
  // Core state
  state = 0;
  previousByte = 0;
  position = 0n;
  // Repetition distances (LZ77 back-references)
  repDistances = [0, 0, 0, 0];
  // Match finding state
  longestMatchLength = 0;
  longestMatchWasFound = false;
  additionalOffset = 0;
  // Probability models for different encoding decisions
  isMatch = initArray(192);
  isRep = initArray(12);
  isRepG0 = initArray(12);
  isRepG1 = initArray(12);
  isRepG2 = initArray(12);
  isRep0Long = initArray(192);
  /**
   * Initialize all probability models to default values
   */
  initModels() {
    initBitModels(this.isMatch);
    initBitModels(this.isRep);
    initBitModels(this.isRepG0);
    initBitModels(this.isRepG1);
    initBitModels(this.isRepG2);
    initBitModels(this.isRep0Long);
  }
  /**
   * Update repetition distances when a new match is found
   */
  updateRepDistances(newDistance, repIndex) {
    if (repIndex === 0) {
      this.repDistances[3] = this.repDistances[2];
      this.repDistances[2] = this.repDistances[1];
      this.repDistances[1] = this.repDistances[0];
      this.repDistances[0] = newDistance;
    } else {
      const temp = this.repDistances[repIndex];
      for (let i = repIndex; i > 0; i--) {
        this.repDistances[i] = this.repDistances[i - 1];
      }
      this.repDistances[0] = temp;
    }
  }
};
var PositionEncoder = class {
  posSlotEncoder = [];
  posEncoders = initArray(114);
  posAlignEncoder;
  constructor() {
    for (let lenState = 0; lenState < 4; lenState++) {
      this.posSlotEncoder[lenState] = createBitTree(6);
    }
    this.posAlignEncoder = createBitTree(4);
  }
  /**
   * Initialize all position models
   */
  init() {
    for (const encoder of this.posSlotEncoder) {
      initBitModels(encoder.models);
    }
    initBitModels(this.posEncoders);
    initBitModels(this.posAlignEncoder.models);
  }
  /**
   * Encode position using optimal method
   */
  encodePosition(distance, lenState, rangeEncoder) {
    const posSlot = this.getPosSlot(distance);
    rangeEncoder.encodeBitTree(this.posSlotEncoder[lenState], posSlot);
    if (posSlot >= 4) {
      const footerBits = (posSlot >> 1) - 1;
      const baseVal = (2 | posSlot & 1) << footerBits;
      const posReduced = distance - baseVal;
      if (posSlot < 14) {
        this.encodeReverseBits(posReduced, footerBits, rangeEncoder);
      } else {
        rangeEncoder.encodeDirectBits(posReduced >> 4, footerBits - 4);
        rangeEncoder.encodeBitTree(this.posAlignEncoder, posReduced & 15);
      }
    }
  }
  /**
   * Calculate price for encoding a position
   */
  getPositionPrice(distance, lenState) {
    const posSlot = this.getPosSlot(distance);
    let price = getBitTreePrice(this.posSlotEncoder[lenState], posSlot);
    if (posSlot >= 4) {
      const footerBits = (posSlot >> 1) - 1;
      const baseVal = (2 | posSlot & 1) << footerBits;
      const posReduced = distance - baseVal;
      if (posSlot < 14) {
        price += this.getReverseBitsPrice(posReduced, footerBits);
      } else {
        price += getDirectBitsPrice(footerBits - 4);
        price += getBitTreePrice(this.posAlignEncoder, posReduced & 15);
      }
    }
    return price;
  }
  getPosSlot(distance) {
    if (distance < 4)
      return distance;
    if (distance < 1 << 31 - 11) {
      return G_FAST_POS[distance >> 6] + 12;
    }
    return G_FAST_POS[distance >> 26] + 52;
  }
  encodeReverseBits(value, numBits, rangeEncoder) {
    let modelIndex = 1;
    for (let i = 0; i < numBits; i++) {
      const bit = value & 1;
      rangeEncoder.encodeBit(this.posEncoders, modelIndex, bit);
      modelIndex = modelIndex << 1 | bit;
      value >>>= 1;
    }
  }
  getReverseBitsPrice(value, numBits) {
    let price = 0;
    let modelIndex = 1;
    for (let i = 0; i < numBits; i++) {
      const bit = value & 1;
      price += getBitPrice(this.posEncoders[modelIndex], bit);
      modelIndex = modelIndex << 1 | bit;
      value >>>= 1;
    }
    return price;
  }
};
var Encoder = class {
  encoderState = new EncoderState();
  positionEncoder = new PositionEncoder();
  // Core state properties
  _state = 0;
  _previousByte = 0;
  _distTableSize = 0;
  _longestMatchWasFound = 0;
  _optimumEndIndex = 0;
  _optimumCurrentIndex = 0;
  _additionalOffset = 0;
  // Dictionary and match finding
  _dictionarySize = 0;
  _matchFinder = null;
  _dictionarySizePrev = 0;
  _numFastBytes = 0;
  // Literal encoding configuration
  _numLiteralContextBits = 0;
  _numLiteralPosStateBits = 0;
  _posStateBits = 0;
  _posStateMask = 0;
  // Stream and processing state
  _needReleaseMFStream = 0;
  _inStream = null;
  _finished = 0;
  nowPos64 = 0n;
  // Distance and repetition arrays
  _repDistances = initArray(4);
  _optimum = [];
  // Range encoder
  _rangeEncoder = {
    stream: null,
    rrange: 0,
    cache: 0,
    low: 0n,
    cacheSize: 0,
    position: 0n,
    encodeBit: () => {
    },
    encodeBitTree: () => {
    },
    encodeDirectBits: () => {
    }
  };
  // Bit model arrays for different types of encoding decisions
  _isMatch = initArray(192);
  _isRep = initArray(12);
  _isRepG0 = initArray(12);
  _isRepG1 = initArray(12);
  _isRepG2 = initArray(12);
  _isRep0Long = initArray(192);
  // Position and alignment encoders
  _posSlotEncoder = [];
  _posEncoders = initArray(114);
  _posAlignEncoder = null;
  // Length encoders
  _lenEncoder = null;
  _repMatchLenEncoder = null;
  // Literal encoder
  _literalEncoder = null;
  // Distance and price arrays
  _matchDistances = [];
  _posSlotPrices = [];
  _distancesPrices = [];
  _alignPrices = initArray(16);
  _matchPriceCount = 0;
  _alignPriceCount = 0;
  // Optimization arrays
  reps = initArray(4);
  repLens = initArray(4);
  // Processing counters
  processedInSize = [0n];
  processedOutSize = [0n];
  finished = [0];
  properties = new Uint8Array(5);
  tempPrices = initArray(128);
  // 128
  // Match finding properties
  _longestMatchLength = 0;
  _matchFinderType = 1;
  _numDistancePairs = 0;
  _numFastBytesPrev = -1;
  backRes = 0;
  constructor() {
  }
  /**
   * Initialize basic encoder state
   */
  baseInit() {
    this._state = 0;
    this._previousByte = 0;
    for (let i = 0; i < 4; ++i) {
      this._repDistances[i] = 0;
    }
  }
  /**
   * Get optimum array
   */
  getOptimum() {
    return this._optimum;
  }
  /**
   * Get back result
   */
  getBackRes() {
    return this.backRes;
  }
  setBackRes(backRes) {
    this.backRes = backRes;
  }
  init() {
    this.baseInit();
    this.encoderState.initModels();
    this.positionEncoder.init();
    this._optimum = [];
    for (let i = 0; i < 4096; i++) {
      this._optimum[i] = {};
    }
    this.initEncoderState();
    initBitModels(this._isMatch);
    initBitModels(this._isRep0Long);
    initBitModels(this._isRep);
    initBitModels(this._isRepG0);
    initBitModels(this._isRepG1);
    initBitModels(this._isRepG2);
    initBitModels(this._posEncoders);
    this.initLiteralEncoder();
    for (let i = 0; i < 4; ++i) {
      initBitModels(this._posSlotEncoder[i].models);
    }
    if (this._lenEncoder) {
      this._lenEncoder.init(1 << this._posStateBits);
    }
    if (this._repMatchLenEncoder) {
      this._repMatchLenEncoder.init(1 << this._posStateBits);
    }
    if (this._posAlignEncoder) {
      initBitModels(this._posAlignEncoder.models);
    }
    this._longestMatchWasFound = 0;
    this._optimumEndIndex = 0;
    this._optimumCurrentIndex = 0;
    this._additionalOffset = 0;
  }
  /**
   * Initialize encoder range coder
   */
  initEncoderState() {
    this._rangeEncoder.low = 0n;
    this._rangeEncoder.rrange = 4294967295;
    this._rangeEncoder.cacheSize = 1;
    this._rangeEncoder.cache = 0;
    this._rangeEncoder.position = 0n;
  }
  /**
   * Initialize literal encoder
   */
  initLiteralEncoder() {
    const totalStates = 1 << this._literalEncoder.numPrevBits + this._literalEncoder.numPosBits;
    for (let i = 0; i < totalStates; ++i) {
      initBitModels(this._literalEncoder.coders[i].decoders);
    }
  }
  /**
   * Create optimum structures
   */
  createOptimumStructures() {
    for (let i = 0; i < 4096; ++i) {
      this._optimum[i] = {};
    }
    for (let i = 0; i < 4; ++i) {
      this._posSlotEncoder[i] = createBitTree(6);
    }
  }
  /**
   * Create length price table encoder
   */
  createLenPriceTableEncoder() {
    const encoder = new LenEncoder();
    encoder.initPriceTable();
    return encoder;
  }
  /**
   * Create literal encoder encoder2
   */
  createLiteralEncoderEncoder2() {
    const encoder = {
      decoders: initArray(768)
    };
    return encoder;
  }
  /**
   * Create literal encoder
   */
  createLiteralEncoder() {
    if (this._literalEncoder != null && this._literalEncoder.numPrevBits == this._numLiteralContextBits && this._literalEncoder.numPosBits == this._numLiteralPosStateBits) {
      return;
    }
    this._literalEncoder = new LitCoder(this._numLiteralPosStateBits, this._numLiteralContextBits);
  }
  /**
   * Initialize completely with proper encoder state
   */
  initialize() {
    this._lenEncoder = this.createLenPriceTableEncoder();
    this._repMatchLenEncoder = this.createLenPriceTableEncoder();
    this._posAlignEncoder = createBitTree(4);
    this._optimum = [];
    this.createOptimumStructures();
    this.createLiteralEncoder();
    this.init();
  }
  /**
   * Configure encoder settings
   */
  configure(mode) {
    this.setDictionarySize(1 << mode.searchDepth);
    this._numFastBytes = mode.filterStrength;
    this._matchFinderType = mode.modeIndex;
    this._numLiteralContextBits = 3;
    this._numLiteralPosStateBits = 0;
    this._posStateBits = 2;
    this._posStateMask = 3;
  }
  /**
   * Set dictionary size
   */
  setDictionarySize(dictionarySize) {
    this._dictionarySize = dictionarySize;
    let dicLogSize = 0;
    for (; dictionarySize > 1 << dicLogSize; ++dicLogSize)
      ;
    this._distTableSize = dicLogSize * 2;
  }
  /**
   * Encode a bit using range coder
   */
  encodeBit(probs, index, symbol) {
    const rangeEncoder = this._rangeEncoder;
    let newBound, prob = probs[index];
    newBound = (rangeEncoder.rrange >>> 11) * prob;
    if (!symbol) {
      rangeEncoder.rrange = newBound;
      probs[index] = prob + (2048 - prob >>> 5);
    } else {
      rangeEncoder.low += BigInt(newBound >>> 0);
      rangeEncoder.rrange -= newBound;
      probs[index] = prob - (prob >>> 5);
    }
    if (!(rangeEncoder.rrange & -16777216)) {
      rangeEncoder.rrange <<= 8;
      this.shiftLow();
    }
  }
  /**
   * Encode bit tree
   */
  encodeBitTree(encoder, symbol) {
    let bit, bitIndex, m = 1;
    for (bitIndex = encoder.numBitLevels; bitIndex != 0; ) {
      bitIndex -= 1;
      bit = symbol >>> bitIndex & 1;
      this.encodeBit(encoder.models, m, bit);
      m = m << 1 | bit;
    }
  }
  /**
   * Encode literal
   */
  encodeLiteral(encoder, symbol) {
    let bit, context = 1;
    for (let i = 7; i >= 0; --i) {
      bit = symbol >> i & 1;
      this.encodeBit(encoder.decoders, context, bit);
      context = context << 1 | bit;
    }
  }
  /**
   * Encode matched literal
   */
  encodeMatched(encoder, matchByte, symbol) {
    let bit, matchBit, state, same = true, context = 1;
    for (let i = 7; i >= 0; --i) {
      bit = symbol >> i & 1;
      state = context;
      if (same) {
        matchBit = matchByte >> i & 1;
        state += 1 + matchBit << 8;
        same = matchBit === bit;
      }
      this.encodeBit(encoder.decoders, state, bit);
      context = context << 1 | bit;
    }
  }
  /**
   * Encode length using direct method calls
   */
  encodeLength(encoder, symbol, posState) {
    encoder.encode(symbol, posState, this);
  }
  /**
   * Encode direct bits
   */
  encodeDirectBits(valueToEncode, numTotalBits) {
    const rangeEncoder = this._rangeEncoder;
    for (let i = numTotalBits - 1; i >= 0; i -= 1) {
      rangeEncoder.rrange >>>= 1;
      if ((valueToEncode >>> i & 1) == 1) {
        rangeEncoder.low += BigInt(rangeEncoder.rrange >>> 0);
      }
      if (!(rangeEncoder.rrange & -16777216)) {
        rangeEncoder.rrange <<= 8;
        this.shiftLow();
      }
    }
  }
  /**
   * Reverse encode
   */
  reverseEncode(symbol) {
    const posAlignEncoder = this._posAlignEncoder;
    if (!posAlignEncoder)
      return;
    let bit, m = 1;
    for (let i = 0; i < posAlignEncoder.numBitLevels; ++i) {
      bit = symbol & 1;
      this.encodeBit(posAlignEncoder.models, m, bit);
      m = m << 1 | bit;
      symbol >>= 1;
    }
  }
  /**
   * Reverse encode range
   */
  reverseEncodeRange(startIndex, numBitLevels, symbol) {
    let bit, m = 1;
    for (let i = 0; i < numBitLevels; ++i) {
      bit = symbol & 1;
      this.encodeBit(this._posEncoders, startIndex + m, bit);
      m = m << 1 | bit;
      symbol >>= 1;
    }
  }
  /**
   * Write end marker
   */
  writeEndMarker(positionState) {
    this.encodeBit(this._isMatch, (this._state << 4) + positionState, 1);
    this.encodeBit(this._isRep, this._state, 0);
    this._state = this._state < 7 ? 7 : 10;
    this.encodeLength(this._lenEncoder, 0, positionState);
    const posSlot = 63;
    const lenToPosState = getLenToPosState(2);
    this.encodeBitTree(this._posSlotEncoder[lenToPosState], posSlot);
    this.encodeDirectBits(67108863, 26);
    this.reverseEncode(15);
  }
  /**
   * Encode length with price table update
   */
  encodeLengthWithPriceUpdate(encoder, symbol, posState) {
    encoder.encodeWithUpdate(symbol, posState, this);
  }
  /**
   * Shift low helper (proper implementation) - public method for external access
   */
  shiftLow() {
    const rangeEncoder = this._rangeEncoder;
    const lowHi = Number(rangeEncoder.low >> 32n & 0xffffffffn);
    const lowLow = Number(rangeEncoder.low & 0xffffffffn);
    if (lowHi != 0 || lowLow < 4278190080) {
      rangeEncoder.position += BigInt(rangeEncoder.cacheSize);
      let temp = rangeEncoder.cache;
      do {
        this.writeToStream(rangeEncoder.stream, temp + lowHi);
        temp = 255;
      } while ((rangeEncoder.cacheSize -= 1) != 0);
      rangeEncoder.cache = lowLow >>> 24 & 255;
    }
    rangeEncoder.cacheSize += 1;
    rangeEncoder.low = BigInt(lowLow & 16777215) << 8n;
  }
  /**
   * Write byte to stream
   */
  writeToStream(stream, b) {
    if (!stream)
      return;
    stream.writeByte(b << 24 >> 24);
  }
  initRangeEncoder() {
    this._rangeEncoder.position = 0n;
    this._rangeEncoder.low = 0n;
    this._rangeEncoder.rrange = -1;
    this._rangeEncoder.cacheSize = 1;
    this._rangeEncoder.cache = 0;
  }
  /**
   * Fill alignment prices for position alignment encoder
   */
  fillAlignPrices() {
    for (let i = 0; i < 16; ++i) {
      this._alignPrices[i] = this.reverseGetPrice(this._posAlignEncoder, i);
    }
    this._alignPriceCount = 0;
  }
  /**
   * Fill distance prices for position encoders
   */
  fillDistancesPrices() {
    let baseVal, bitTreeEncoder, footerBits, posSlot, st, st2;
    for (let i = 4; i < 128; ++i) {
      posSlot = this.getPosSlot(i);
      footerBits = (posSlot >> 1) - 1;
      baseVal = (2 | posSlot & 1) << footerBits;
      this.tempPrices[i] = this.reverseGetPriceArray(this._posEncoders, baseVal - posSlot - 1, footerBits, i - baseVal);
    }
    for (let lenToPosState = 0; lenToPosState < 4; ++lenToPosState) {
      bitTreeEncoder = this._posSlotEncoder[lenToPosState];
      st = lenToPosState << 6;
      for (posSlot = 0; posSlot < this._distTableSize; posSlot += 1) {
        this._posSlotPrices[st + posSlot] = this.getEncoderBitTreePrice(bitTreeEncoder, posSlot);
      }
      for (posSlot = 14; posSlot < this._distTableSize; posSlot += 1) {
        this._posSlotPrices[st + posSlot] += (posSlot >> 1) - 1 - 4 << 6;
      }
      st2 = lenToPosState * 128;
      for (let i = 0; i < 4; ++i) {
        this._distancesPrices[st2 + i] = this._posSlotPrices[st + i];
      }
      for (let i = 4; i < 128; ++i) {
        this._distancesPrices[st2 + i] = this._posSlotPrices[st + this.getPosSlot(i)] + this.tempPrices[i];
      }
    }
    this._matchPriceCount = 0;
  }
  /**
   * Get position slot for a distance value
   */
  getPosSlot(pos) {
    if (pos < 2048) {
      return G_FAST_POS[pos];
    }
    if (pos < 2097152) {
      return G_FAST_POS[pos >> 10] + 20;
    }
    return G_FAST_POS[pos >> 20] + 40;
  }
  /**
   * Get reverse price for bit tree encoder
   */
  reverseGetPrice(encoder, symbol) {
    let bit, m = 1, price = 0;
    for (let i = encoder.numBitLevels; i != 0; i -= 1) {
      bit = symbol & 1;
      symbol >>>= 1;
      price += this.getPrice(encoder.models[m], bit);
      m = m << 1 | bit;
    }
    return price;
  }
  /**
   * Get reverse price for array of models
   */
  reverseGetPriceArray(models, startIndex, numBitLevels, symbol) {
    let bit, m = 1, price = 0;
    for (let i = numBitLevels; i != 0; i -= 1) {
      bit = symbol & 1;
      symbol >>>= 1;
      price += PROB_PRICES[((models[startIndex + m] - bit ^ -bit) & 2047) >>> 2];
      m = m << 1 | bit;
    }
    return price;
  }
  /**
   * Get price for probability model (optimized)
   */
  getPrice(prob, symbol) {
    return getBitPrice(prob, symbol);
  }
  /**
   * Get price for bit tree encoder
   */
  getEncoderBitTreePrice(encoder, symbol) {
    return getBitTreePrice(encoder, symbol);
  }
  /**
   * Create encoder optimization structures (optimized)
   */
  createEncoderStructures() {
    this._optimum = [];
    for (let i = 0; i < 4096; i++) {
      this._optimum[i] = {};
    }
    for (let i = 0; i < 4096; ++i) {
      this._optimum[i] = {};
    }
    this._posSlotEncoder = new Array(4);
    for (let i = 0; i < 4; ++i) {
      this._posSlotEncoder[i] = createBitTree(6);
    }
  }
  /**
   * Get literal encoder subcoder (utility method)
   */
  getSubCoderUtility(pos, prevByte) {
    const posBits = pos & this._literalEncoder.posMask;
    const posShifted = posBits << this._literalEncoder.numPrevBits;
    const prevByteShift = 8 - this._literalEncoder.numPrevBits;
    const prevByteBits = (prevByte & 255) >>> prevByteShift;
    const coderIndex = posShifted + prevByteBits;
    return this._literalEncoder.coders[coderIndex];
  }
  // ── Encoding orchestration methods (moved from LZMA) ──
  makeAsChar(optimum) {
    optimum.backPrev = -1;
    optimum.prev1IsChar = 0;
  }
  makeAsShortRep(optimum) {
    optimum.backPrev = 0;
    optimum.prev1IsChar = 0;
  }
  releaseMFStream() {
    if (this._matchFinder && this._needReleaseMFStream) {
      this._matchFinder._stream = null;
      this._needReleaseMFStream = 0;
    }
  }
  releaseStreams() {
    this.releaseMFStream();
    this._rangeEncoder.stream = null;
  }
  getProcessedSizeAdd() {
    return BigInt(this._rangeEncoder.cacheSize) + this._rangeEncoder.position + 4n;
  }
  getSubCoder(pos, prevByte) {
    const subCoder = this._literalEncoder.getSubCoder(pos, prevByte);
    return { decoders: subCoder.decoders };
  }
  getLiteralPrice(encoder, matchMode, matchByte, symbol) {
    let bit, context = 1, i = 7, matchBit, price = 0;
    if (matchMode) {
      for (; i >= 0; --i) {
        matchBit = matchByte >> i & 1;
        bit = symbol >> i & 1;
        price += getBitPrice(encoder.decoders[(1 + matchBit << 8) + context], bit);
        context = context << 1 | bit;
        if (matchBit != bit) {
          --i;
          break;
        }
      }
    }
    for (; i >= 0; --i) {
      bit = symbol >> i & 1;
      price += getBitPrice(encoder.decoders[context], bit);
      context = context << 1 | bit;
    }
    return price;
  }
  getPosLenPrice(pos, len, posState) {
    let price, lenToPosState = getLenToPosState(len);
    if (pos < 128) {
      price = this._distancesPrices[lenToPosState * 128 + pos];
    } else {
      const position = (lenToPosState << 6) + this.getPosSlot2(pos);
      price = this._posSlotPrices[position] + this._alignPrices[pos & 15];
    }
    return price + this._lenEncoder.getPrice(len - 2, posState);
  }
  getPureRepPrice(repIndex, state, posState) {
    let price;
    if (!repIndex) {
      price = PROB_PRICES[this._isRepG0[state] >>> 2];
      price += PROB_PRICES[2048 - this._isRep0Long[(state << 4) + posState] >>> 2];
    } else {
      price = PROB_PRICES[2048 - this._isRepG0[state] >>> 2];
      if (repIndex == 1) {
        price += PROB_PRICES[this._isRepG1[state] >>> 2];
      } else {
        price += PROB_PRICES[2048 - this._isRepG1[state] >>> 2];
        price += getBitPrice(this._isRepG2[state], repIndex - 2);
      }
    }
    return price;
  }
  getRepLen1Price(posState) {
    const repG0Price = PROB_PRICES[this._isRepG0[this._state] >>> 2];
    const rep0LongPrice = PROB_PRICES[this._isRep0Long[(this._state << 4) + posState] >>> 2];
    return repG0Price + rep0LongPrice;
  }
  getPosSlot2(pos) {
    if (pos < 131072) {
      return G_FAST_POS[pos >> 6] + 12;
    }
    if (pos < 134217728) {
      return G_FAST_POS[pos >> 16] + 32;
    }
    return G_FAST_POS[pos >> 26] + 52;
  }
  movePosHelper(num) {
    if (num > 0) {
      this._matchFinder.skip(num);
      this._additionalOffset += num;
    }
  }
  readMatchDistances() {
    let lenRes = 0;
    this._numDistancePairs = this._matchFinder.getMatches(this._matchDistances);
    if (this._numDistancePairs > 0) {
      lenRes = this._matchDistances[this._numDistancePairs - 2];
      if (lenRes == this._numFastBytes) {
        lenRes += this._matchFinder.getMatchLen(lenRes - 1, this._matchDistances[this._numDistancePairs - 1], 273 - lenRes);
      }
    }
    this._additionalOffset += 1;
    return lenRes;
  }
  flushEncoding(nowPos) {
    this.releaseMFStream();
    this.writeEndMarker(nowPos & this._posStateMask);
    for (let i = 0; i < 5; ++i) {
      this.shiftLow();
    }
  }
  backward(cur) {
    let backCur, backMem, posMem, posPrev;
    this._optimumEndIndex = cur;
    posMem = this._optimum[cur].posPrev;
    backMem = this._optimum[cur].backPrev;
    do {
      if (this._optimum[cur].prev1IsChar) {
        this.makeAsChar(this._optimum[posMem]);
        this._optimum[posMem].posPrev = posMem - 1;
        if (this._optimum[cur].prev2) {
          this._optimum[posMem - 1].prev1IsChar = 0;
          this._optimum[posMem - 1].posPrev = this._optimum[cur].posPrev2;
          this._optimum[posMem - 1].backPrev = this._optimum[cur].backPrev2;
        }
      }
      posPrev = posMem;
      backCur = backMem;
      backMem = this._optimum[posPrev].backPrev;
      posMem = this._optimum[posPrev].posPrev;
      this._optimum[posPrev].backPrev = backCur;
      this._optimum[posPrev].posPrev = cur;
      cur = posPrev;
    } while (cur > 0);
    this.backRes = this._optimum[0].backPrev;
    this._optimumCurrentIndex = this._optimum[0].posPrev;
    return this._optimumCurrentIndex;
  }
  getOptimumLength(position) {
    let cur, curAnd1Price, curAndLenCharPrice, curAndLenPrice, curBack, curPrice, currentByte, distance, len, lenEnd, lenMain, lenTest, lenTest2, lenTestTemp, matchByte, matchPrice, newLen, nextIsChar, nextMatchPrice, nextOptimum, nextRepMatchPrice, normalMatchPrice, numAvailableBytes, numAvailableBytesFull, numDistancePairs, offs, offset, opt, optimum, pos, posPrev, posState, posStateNext, price_4, repIndex, repLen, repMatchPrice, repMaxIndex, shortRepPrice, startLen, state, state2, t2, price, price_0, price_1, price_2, price_3, lenRes;
    if (this._optimumEndIndex != this._optimumCurrentIndex) {
      lenRes = this._optimum[this._optimumCurrentIndex].posPrev - this._optimumCurrentIndex;
      this.backRes = this._optimum[this._optimumCurrentIndex].backPrev;
      this._optimumCurrentIndex = this._optimum[this._optimumCurrentIndex].posPrev;
      return lenRes;
    }
    this._optimumCurrentIndex = this._optimumEndIndex = 0;
    if (this._longestMatchWasFound) {
      lenMain = this._longestMatchLength;
      this._longestMatchWasFound = 0;
    } else {
      lenMain = this.readMatchDistances();
    }
    numDistancePairs = this._numDistancePairs;
    numAvailableBytes = this._matchFinder.getNumAvailableBytes() + 1;
    if (numAvailableBytes < 2) {
      this.backRes = -1;
      return 1;
    }
    if (numAvailableBytes > 273) {
      numAvailableBytes = 273;
    }
    repMaxIndex = 0;
    for (let i = 0; i < 4; ++i) {
      this.reps[i] = this._repDistances[i];
      this.repLens[i] = this._matchFinder.getMatchLen(-1, this.reps[i], 273);
      if (this.repLens[i] > this.repLens[repMaxIndex]) {
        repMaxIndex = i;
      }
    }
    if (this.repLens[repMaxIndex] >= this._numFastBytes) {
      this.backRes = repMaxIndex;
      lenRes = this.repLens[repMaxIndex];
      this.movePosHelper(lenRes - 1);
      return lenRes;
    }
    if (lenMain >= this._numFastBytes) {
      this.backRes = this._matchDistances[numDistancePairs - 1] + 4;
      this.movePosHelper(lenMain - 1);
      return lenMain;
    }
    currentByte = this._matchFinder.getIndexByte(-1);
    matchByte = this._matchFinder.getIndexByte(-this._repDistances[0] - 1 - 1);
    if (lenMain < 2 && currentByte != matchByte && this.repLens[repMaxIndex] < 2) {
      this.backRes = -1;
      return 1;
    }
    this._optimum[0].state = this._state;
    posState = position & this._posStateMask;
    this._optimum[1].price = PROB_PRICES[this._isMatch[(this._state << 4) + posState] >>> 2] + this.getLiteralPrice(this.getSubCoder(position, this._previousByte), this._state >= 7, matchByte, currentByte);
    this.makeAsChar(this._optimum[1]);
    matchPrice = PROB_PRICES[2048 - this._isMatch[(this._state << 4) + posState] >>> 2];
    repMatchPrice = matchPrice + PROB_PRICES[2048 - this._isRep[this._state] >>> 2];
    if (matchByte == currentByte) {
      shortRepPrice = repMatchPrice + this.getRepLen1Price(posState);
      if (shortRepPrice < this._optimum[1].price) {
        this._optimum[1].price = shortRepPrice;
        this.makeAsShortRep(this._optimum[1]);
      }
    }
    lenEnd = lenMain >= this.repLens[repMaxIndex] ? lenMain : this.repLens[repMaxIndex];
    if (lenEnd < 2) {
      this.backRes = this._optimum[1].backPrev;
      return 1;
    }
    this._optimum[1].posPrev = 0;
    this._optimum[0].backs0 = this.reps[0];
    this._optimum[0].backs1 = this.reps[1];
    this._optimum[0].backs2 = this.reps[2];
    this._optimum[0].backs3 = this.reps[3];
    len = lenEnd;
    do {
      this._optimum[len].price = INFINITY_PRICE;
      len -= 1;
    } while (len >= 2);
    for (let i = 0; i < 4; ++i) {
      repLen = this.repLens[i];
      if (repLen < 2) {
        continue;
      }
      price_4 = repMatchPrice + this.getPureRepPrice(i, this._state, posState);
      do {
        curAndLenPrice = price_4 + this._repMatchLenEncoder.getPrice(repLen - 2, posState);
        optimum = this._optimum[repLen];
        if (curAndLenPrice < optimum.price) {
          optimum.price = curAndLenPrice;
          optimum.posPrev = 0;
          optimum.backPrev = i;
          optimum.prev1IsChar = 0;
        }
      } while ((repLen -= 1) >= 2);
    }
    normalMatchPrice = matchPrice + PROB_PRICES[this._isRep[this._state] >>> 2];
    len = this.repLens[0] >= 2 ? this.repLens[0] + 1 : 2;
    if (len <= lenMain) {
      offs = 0;
      while (len > this._matchDistances[offs]) {
        offs += 2;
      }
      for (; ; len += 1) {
        distance = this._matchDistances[offs + 1];
        curAndLenPrice = normalMatchPrice + this.getPosLenPrice(distance, len, posState);
        optimum = this._optimum[len];
        if (curAndLenPrice < optimum.price) {
          optimum.price = curAndLenPrice;
          optimum.posPrev = 0;
          optimum.backPrev = distance + 4;
          optimum.prev1IsChar = 0;
        }
        if (len == this._matchDistances[offs]) {
          offs += 2;
          if (offs == numDistancePairs) {
            break;
          }
        }
      }
    }
    cur = 0;
    while (1) {
      ++cur;
      if (cur == lenEnd) {
        return this.backward(cur);
      }
      newLen = this.readMatchDistances();
      numDistancePairs = this._numDistancePairs;
      if (newLen >= this._numFastBytes) {
        this._longestMatchLength = newLen;
        this._longestMatchWasFound = 1;
        return this.backward(cur);
      }
      position += 1;
      posPrev = this._optimum[cur].posPrev;
      if (this._optimum[cur].prev1IsChar) {
        posPrev -= 1;
        if (this._optimum[cur].prev2) {
          state = this._optimum[this._optimum[cur].posPrev2].state;
          if (this._optimum[cur].backPrev2 < 4) {
            state = state < 7 ? 8 : 11;
          } else {
            state = state < 7 ? 7 : 10;
          }
        } else {
          state = this._optimum[posPrev].state;
        }
        state = stateUpdateChar(state);
      } else {
        state = this._optimum[posPrev].state;
      }
      if (posPrev == cur - 1) {
        if (!this._optimum[cur].backPrev) {
          state = state < 7 ? 9 : 11;
        } else {
          state = stateUpdateChar(state);
        }
      } else {
        if (this._optimum[cur].prev1IsChar && this._optimum[cur].prev2) {
          posPrev = this._optimum[cur].posPrev2;
          pos = this._optimum[cur].backPrev2;
          state = state < 7 ? 8 : 11;
        } else {
          pos = this._optimum[cur].backPrev;
          if (pos < 4) {
            state = state < 7 ? 8 : 11;
          } else {
            state = state < 7 ? 7 : 10;
          }
        }
        opt = this._optimum[posPrev];
        if (pos < 4) {
          if (!pos) {
            this.reps[0] = opt.backs0;
            this.reps[1] = opt.backs1;
            this.reps[2] = opt.backs2;
            this.reps[3] = opt.backs3;
          } else if (pos == 1) {
            this.reps[0] = opt.backs1;
            this.reps[1] = opt.backs0;
            this.reps[2] = opt.backs2;
            this.reps[3] = opt.backs3;
          } else if (pos == 2) {
            this.reps[0] = opt.backs2;
            this.reps[1] = opt.backs0;
            this.reps[2] = opt.backs1;
            this.reps[3] = opt.backs3;
          } else {
            this.reps[0] = opt.backs3;
            this.reps[1] = opt.backs0;
            this.reps[2] = opt.backs1;
            this.reps[3] = opt.backs2;
          }
        } else {
          this.reps[0] = pos - 4;
          this.reps[1] = opt.backs0;
          this.reps[2] = opt.backs1;
          this.reps[3] = opt.backs2;
        }
      }
      this._optimum[cur].state = state;
      this._optimum[cur].backs0 = this.reps[0];
      this._optimum[cur].backs1 = this.reps[1];
      this._optimum[cur].backs2 = this.reps[2];
      this._optimum[cur].backs3 = this.reps[3];
      curPrice = this._optimum[cur].price;
      currentByte = this._matchFinder.getIndexByte(-1);
      matchByte = this._matchFinder.getIndexByte(-this.reps[0] - 1 - 1);
      posState = position & this._posStateMask;
      curAnd1Price = curPrice + PROB_PRICES[this._isMatch[(state << 4) + posState] >>> 2] + this.getLiteralPrice(this.getSubCoder(position, this._matchFinder.getIndexByte(-2)), state >= 7, matchByte, currentByte);
      nextOptimum = this._optimum[cur + 1];
      nextIsChar = 0;
      if (curAnd1Price < nextOptimum.price) {
        nextOptimum.price = curAnd1Price;
        nextOptimum.posPrev = cur;
        nextOptimum.backPrev = -1;
        nextOptimum.prev1IsChar = 0;
        nextIsChar = 1;
      }
      matchPrice = curPrice + PROB_PRICES[2048 - this._isMatch[(state << 4) + posState] >>> 2];
      repMatchPrice = matchPrice + PROB_PRICES[2048 - this._isRep[state] >>> 2];
      if (matchByte == currentByte && !(nextOptimum.posPrev < cur && !nextOptimum.backPrev)) {
        shortRepPrice = repMatchPrice + (PROB_PRICES[this._isRepG0[state] >>> 2] + PROB_PRICES[this._isRep0Long[(state << 4) + posState] >>> 2]);
        if (shortRepPrice <= nextOptimum.price) {
          nextOptimum.price = shortRepPrice;
          nextOptimum.posPrev = cur;
          nextOptimum.backPrev = 0;
          nextOptimum.prev1IsChar = 0;
          nextIsChar = 1;
        }
      }
      numAvailableBytesFull = this._matchFinder.getNumAvailableBytes() + 1;
      numAvailableBytesFull = 4095 - cur < numAvailableBytesFull ? 4095 - cur : numAvailableBytesFull;
      numAvailableBytes = numAvailableBytesFull;
      if (numAvailableBytes < 2) {
        continue;
      }
      if (numAvailableBytes > this._numFastBytes) {
        numAvailableBytes = this._numFastBytes;
      }
      if (!nextIsChar && matchByte != currentByte) {
        t2 = Math.min(numAvailableBytesFull - 1, this._numFastBytes);
        lenTest2 = this._matchFinder.getMatchLen(0, this.reps[0], t2);
        if (lenTest2 >= 2) {
          state2 = stateUpdateChar(state);
          posStateNext = position + 1 & this._posStateMask;
          nextRepMatchPrice = curAnd1Price + PROB_PRICES[2048 - this._isMatch[(state2 << 4) + posStateNext] >>> 2] + PROB_PRICES[2048 - this._isRep[state2] >>> 2];
          offset = cur + 1 + lenTest2;
          while (lenEnd < offset) {
            this._optimum[lenEnd += 1].price = INFINITY_PRICE;
          }
          curAndLenPrice = nextRepMatchPrice + (price = this._repMatchLenEncoder.getPrice(lenTest2 - 2, posStateNext), price + this.getPureRepPrice(0, state2, posStateNext));
          optimum = this._optimum[offset];
          if (curAndLenPrice < optimum.price) {
            optimum.price = curAndLenPrice;
            optimum.posPrev = cur + 1;
            optimum.backPrev = 0;
            optimum.prev1IsChar = 1;
            optimum.prev2 = 0;
          }
        }
      }
      startLen = 2;
      for (repIndex = 0; repIndex < 4; ++repIndex) {
        lenTest = this._matchFinder.getMatchLen(-1, this.reps[repIndex], numAvailableBytes);
        if (lenTest < 2) {
          continue;
        }
        lenTestTemp = lenTest;
        do {
          while (lenEnd < cur + lenTest) {
            this._optimum[lenEnd += 1].price = INFINITY_PRICE;
          }
          curAndLenPrice = repMatchPrice + (price_0 = this._repMatchLenEncoder.getPrice(lenTest - 2, posState), price_0 + this.getPureRepPrice(repIndex, state, posState));
          optimum = this._optimum[cur + lenTest];
          if (curAndLenPrice < optimum.price) {
            optimum.price = curAndLenPrice;
            optimum.posPrev = cur;
            optimum.backPrev = repIndex;
            optimum.prev1IsChar = 0;
          }
        } while ((lenTest -= 1) >= 2);
        lenTest = lenTestTemp;
        if (!repIndex) {
          startLen = lenTest + 1;
        }
        if (lenTest < numAvailableBytesFull) {
          t2 = Math.min(numAvailableBytesFull - 1 - lenTest, this._numFastBytes);
          lenTest2 = this._matchFinder.getMatchLen(lenTest, this.reps[repIndex], t2);
          if (lenTest2 >= 2) {
            state2 = state < 7 ? 8 : 11;
            posStateNext = position + lenTest & this._posStateMask;
            curAndLenCharPrice = repMatchPrice + (price_1 = this._repMatchLenEncoder.getPrice(lenTest - 2, posState), price_1 + this.getPureRepPrice(repIndex, state, posState)) + PROB_PRICES[this._isMatch[(state2 << 4) + posStateNext] >>> 2] + this.getLiteralPrice(this.getSubCoder(position + lenTest, this._matchFinder.getIndexByte(lenTest - 1 - 1)), true, this._matchFinder.getIndexByte(lenTest - 1 - (this.reps[repIndex] + 1)), this._matchFinder.getIndexByte(lenTest - 1));
            state2 = stateUpdateChar(state2);
            posStateNext = position + lenTest + 1 & this._posStateMask;
            nextMatchPrice = curAndLenCharPrice + PROB_PRICES[2048 - this._isMatch[(state2 << 4) + posStateNext] >>> 2];
            nextRepMatchPrice = nextMatchPrice + PROB_PRICES[2048 - this._isRep[state2] >>> 2];
            offset = lenTest + 1 + lenTest2;
            while (lenEnd < cur + offset) {
              this._optimum[lenEnd += 1].price = INFINITY_PRICE;
            }
            curAndLenPrice = nextRepMatchPrice + (price_2 = this._repMatchLenEncoder.getPrice(lenTest2 - 2, posStateNext), price_2 + this.getPureRepPrice(0, state2, posStateNext));
            optimum = this._optimum[cur + offset];
            if (curAndLenPrice < optimum.price) {
              optimum.price = curAndLenPrice;
              optimum.posPrev = cur + lenTest + 1;
              optimum.backPrev = 0;
              optimum.prev1IsChar = 1;
              optimum.prev2 = 1;
              optimum.posPrev2 = cur;
              optimum.backPrev2 = repIndex;
            }
          }
        }
      }
      if (newLen > numAvailableBytes) {
        newLen = numAvailableBytes;
        for (numDistancePairs = 0; newLen > this._matchDistances[numDistancePairs]; numDistancePairs += 2) {
        }
        this._matchDistances[numDistancePairs] = newLen;
        numDistancePairs += 2;
      }
      if (newLen >= startLen) {
        normalMatchPrice = matchPrice + PROB_PRICES[this._isRep[state] >>> 2];
        while (lenEnd < cur + newLen) {
          this._optimum[lenEnd += 1].price = INFINITY_PRICE;
        }
        offs = 0;
        while (startLen > this._matchDistances[offs]) {
          offs += 2;
        }
        for (lenTest = startLen; ; lenTest += 1) {
          curBack = this._matchDistances[offs + 1];
          curAndLenPrice = normalMatchPrice + this.getPosLenPrice(curBack, lenTest, posState);
          optimum = this._optimum[cur + lenTest];
          if (curAndLenPrice < optimum.price) {
            optimum.price = curAndLenPrice;
            optimum.posPrev = cur;
            optimum.backPrev = curBack + 4;
            optimum.prev1IsChar = 0;
          }
          if (lenTest == this._matchDistances[offs]) {
            if (lenTest < numAvailableBytesFull) {
              t2 = Math.min(numAvailableBytesFull - 1 - lenTest, this._numFastBytes);
              lenTest2 = this._matchFinder.getMatchLen(lenTest, curBack, t2);
              if (lenTest2 >= 2) {
                state2 = state < 7 ? 7 : 10;
                posStateNext = position + lenTest & this._posStateMask;
                curAndLenCharPrice = curAndLenPrice + PROB_PRICES[this._isMatch[(state2 << 4) + posStateNext] >>> 2] + this.getLiteralPrice(this.getSubCoder(position + lenTest, this._matchFinder.getIndexByte(lenTest - 1 - 1)), true, this._matchFinder.getIndexByte(lenTest - (curBack + 1) - 1), this._matchFinder.getIndexByte(lenTest - 1));
                state2 = stateUpdateChar(state2);
                posStateNext = position + lenTest + 1 & this._posStateMask;
                nextMatchPrice = curAndLenCharPrice + PROB_PRICES[2048 - this._isMatch[(state2 << 4) + posStateNext] >>> 2];
                nextRepMatchPrice = nextMatchPrice + PROB_PRICES[2048 - this._isRep[state2] >>> 2];
                offset = lenTest + 1 + lenTest2;
                while (lenEnd < cur + offset) {
                  this._optimum[lenEnd += 1].price = INFINITY_PRICE;
                }
                curAndLenPrice = nextRepMatchPrice + (price_3 = this._repMatchLenEncoder.getPrice(lenTest2 - 2, posStateNext), price_3 + this.getPureRepPrice(0, state2, posStateNext));
                optimum = this._optimum[cur + offset];
                if (curAndLenPrice < optimum.price) {
                  optimum.price = curAndLenPrice;
                  optimum.posPrev = cur + lenTest + 1;
                  optimum.backPrev = 0;
                  optimum.prev1IsChar = 1;
                  optimum.prev2 = 1;
                  optimum.posPrev2 = cur;
                  optimum.backPrev2 = curBack + 4;
                }
              }
            }
            offs += 2;
            if (offs == numDistancePairs) {
              break;
            }
          }
        }
      }
    }
    return 1;
  }
  codeOneBlock() {
    let baseVal, complexState, curByte, distance, footerBits, len, lenToPosState, matchByte, pos, posReduced, posSlot, posState, progressPosValuePrev, subCoder;
    this.processedInSize[0] = 0n;
    this.processedOutSize[0] = 0n;
    this.finished[0] = 1;
    progressPosValuePrev = this.nowPos64;
    if (this._inStream) {
      this._matchFinder._stream = this._inStream;
      this._matchFinder.init();
      this._needReleaseMFStream = 1;
      this._inStream = null;
    }
    if (this._finished) {
      return;
    }
    this._finished = 1;
    if (this.nowPos64 === 0n) {
      if (!this._matchFinder.getNumAvailableBytes()) {
        this.flushEncoding(Number(this.nowPos64 & 0xffffffffn));
        return;
      }
      this.readMatchDistances();
      posState = Number(this.nowPos64 & 0xffffffffn) & this._posStateMask;
      this.encodeBit(this._isMatch, (this._state << 4) + posState, 0);
      this._state = stateUpdateChar(this._state);
      curByte = this._matchFinder.getIndexByte(-this._additionalOffset);
      this.encodeLiteral(this.getSubCoder(Number(this.nowPos64 & 0xffffffffn), this._previousByte), curByte);
      this._previousByte = curByte;
      this._additionalOffset -= 1;
      this.nowPos64 += 1n;
    }
    if (!this._matchFinder.getNumAvailableBytes()) {
      this.flushEncoding(Number(this.nowPos64 & 0xffffffffn));
      return;
    }
    while (1) {
      len = this.getOptimumLength(Number(this.nowPos64 & 0xffffffffn));
      pos = this.backRes;
      posState = Number(this.nowPos64 & 0xffffffffn) & this._posStateMask;
      complexState = (this._state << 4) + posState;
      if (len == 1 && pos == -1) {
        this.encodeBit(this._isMatch, complexState, 0);
        curByte = this._matchFinder.getIndexByte(-this._additionalOffset);
        subCoder = this.getSubCoder(Number(this.nowPos64 & 0xffffffffn), this._previousByte);
        if (this._state < 7) {
          this.encodeLiteral(subCoder, curByte);
        } else {
          matchByte = this._matchFinder.getIndexByte(-this._repDistances[0] - 1 - this._additionalOffset);
          this.encodeMatched(subCoder, matchByte, curByte);
        }
        this._previousByte = curByte;
        this._state = stateUpdateChar(this._state);
      } else {
        this.encodeBit(this._isMatch, complexState, 1);
        if (pos < 4) {
          this.encodeBit(this._isRep, this._state, 1);
          if (!pos) {
            this.encodeBit(this._isRepG0, this._state, 0);
            if (len == 1) {
              this.encodeBit(this._isRep0Long, complexState, 0);
            } else {
              this.encodeBit(this._isRep0Long, complexState, 1);
            }
          } else {
            this.encodeBit(this._isRepG0, this._state, 1);
            if (pos == 1) {
              this.encodeBit(this._isRepG1, this._state, 0);
            } else {
              this.encodeBit(this._isRepG1, this._state, 1);
              this.encodeBit(this._isRepG2, this._state, pos - 2);
            }
          }
          if (len == 1) {
            this._state = this._state < 7 ? 9 : 11;
          } else {
            this.encodeLength(this._repMatchLenEncoder, len - 2, posState);
            this._state = this._state < 7 ? 8 : 11;
          }
          distance = this._repDistances[pos];
          if (pos != 0) {
            for (let i = pos; i >= 1; --i) {
              this._repDistances[i] = this._repDistances[i - 1];
            }
            this._repDistances[0] = distance;
          }
        } else {
          this.encodeBit(this._isRep, this._state, 0);
          this._state = this._state < 7 ? 7 : 10;
          this.encodeLength(this._lenEncoder, len - 2, posState);
          pos -= 4;
          posSlot = this.getPosSlot(pos);
          lenToPosState = getLenToPosState(len);
          this.encodeBitTree(this._posSlotEncoder[lenToPosState], posSlot);
          if (posSlot >= 4) {
            footerBits = (posSlot >> 1) - 1;
            baseVal = (2 | posSlot & 1) << footerBits;
            posReduced = pos - baseVal;
            if (posSlot < 14) {
              this.reverseEncodeRange(baseVal - posSlot - 1, footerBits, posReduced);
            } else {
              this.encodeDirectBits(posReduced >> 4, footerBits - 4);
              this.reverseEncode(posReduced & 15);
              this._alignPriceCount += 1;
            }
          }
          distance = pos;
          for (let i = 3; i >= 1; --i) {
            this._repDistances[i] = this._repDistances[i - 1];
          }
          this._repDistances[0] = distance;
          this._matchPriceCount += 1;
        }
        this._previousByte = this._matchFinder.getIndexByte(len - 1 - this._additionalOffset);
      }
      this._additionalOffset -= len;
      this.nowPos64 += BigInt(len);
      if (!this._additionalOffset) {
        if (this._matchPriceCount >= 128) {
          this.fillDistancesPrices();
        }
        if (this._alignPriceCount >= 16) {
          this.fillAlignPrices();
        }
        this.processedInSize[0] = this.nowPos64;
        this.processedOutSize[0] = this.getProcessedSizeAdd();
        if (!this._matchFinder.getNumAvailableBytes()) {
          this.flushEncoding(Number(this.nowPos64 & 0xffffffffn));
          return;
        }
        if (this.nowPos64 - progressPosValuePrev >= 0x1000n) {
          this._finished = 0;
          this.finished[0] = 0;
          return;
        }
      }
    }
  }
  createMatchFinder() {
    if (!this._matchFinder) {
      const binTree = new BinTreeMatchFinder();
      let numHashBytes = 4;
      if (!this._matchFinderType) {
        numHashBytes = 2;
      }
      binTree.setType(numHashBytes);
      this._matchFinder = binTree;
    }
    this.createLiteralEncoder();
    if (this._dictionarySize == this._dictionarySizePrev && this._numFastBytesPrev == this._numFastBytes) {
      return;
    }
    this._matchFinder.create(this._dictionarySize, this._numFastBytes, 4096, 274);
    this._dictionarySizePrev = this._dictionarySize;
    this._numFastBytesPrev = this._numFastBytes;
  }
  writeHeaderProperties(output) {
    this.properties[0] = (this._posStateBits * 5 + this._numLiteralPosStateBits) * 9 + this._numLiteralContextBits & 255;
    for (let byteIndex = 0; byteIndex < 4; byteIndex++) {
      this.properties[1 + byteIndex] = this._dictionarySize >> 8 * byteIndex & 255;
    }
    for (let i = 0; i < 5; i++) {
      output.writeByte(this.properties[i]);
    }
  }
  initCompression(input, output, len, mode) {
    if (len < -1n) {
      throw new Error("invalid length " + len);
    }
    this.initialize();
    this.configure(mode);
    this.writeHeaderProperties(output);
    for (let i = 0; i < 64; i += 8) {
      output.writeByte(Number(len >> BigInt(i) & 0xffn) << 24 >> 24);
    }
    this._needReleaseMFStream = 0;
    this._inStream = input;
    this._finished = 0;
    this.createMatchFinder();
    this._rangeEncoder.stream = output;
    this.init();
    this.fillDistancesPrices();
    this.fillAlignPrices();
    this._lenEncoder.setTableSize(this._numFastBytes + 1 - 2);
    this._lenEncoder.updateTables(1 << this._posStateBits);
    this._repMatchLenEncoder.setTableSize(this._numFastBytes + 1 - 2);
    this._repMatchLenEncoder.updateTables(1 << this._posStateBits);
    this.nowPos64 = 0n;
  }
  compress(input, output, mode) {
    this.initCompression(input, output, BigInt(input.count), mode);
    do {
      this.codeOneBlock();
      if (this.finished[0]) {
        this.releaseStreams();
        break;
      }
    } while (true);
  }
};

// node_modules/lzma1/lib/streams.js
var InputBuffer = class {
  buf;
  pos = 0;
  count;
  constructor(data) {
    this.buf = data;
    this.count = data.length;
  }
  readByte() {
    if (this.pos >= this.count)
      return -1;
    return this.buf[this.pos++] & 255;
  }
  readBytes(dest, off, len) {
    if (this.pos >= this.count)
      return -1;
    len = Math.min(len, this.count - this.pos);
    dest.set(this.buf.subarray(this.pos, this.pos + len), off);
    this.pos += len;
    return len;
  }
  get remaining() {
    return this.count - this.pos;
  }
};
var OutputBuffer = class {
  buf;
  count = 0;
  constructor(capacity = 32) {
    this.buf = new Uint8Array(capacity);
  }
  grow(requiredSize) {
    const newSize = Math.max(this.buf.length * 2, requiredSize);
    const newBuf = new Uint8Array(newSize);
    newBuf.set(this.buf.subarray(0, this.count));
    this.buf = newBuf;
  }
  writeByte(b) {
    if (this.count >= this.buf.length) {
      this.grow(this.count + 1);
    }
    this.buf[this.count++] = b;
  }
  writeBytes(src, off, len) {
    const requiredSize = this.count + len;
    if (requiredSize > this.buf.length) {
      this.grow(requiredSize);
    }
    this.buf.set(src.subarray(off, off + len), this.count);
    this.count += len;
  }
  write(buf) {
    this.writeBytes(buf, 0, buf.length);
  }
  toArray() {
    return this.buf.slice(0, this.count);
  }
};

// node_modules/lzma1/lib/lzma.js
var MODES = {
  1: { searchDepth: 16, filterStrength: 64, modeIndex: 0 },
  2: { searchDepth: 20, filterStrength: 64, modeIndex: 0 },
  3: { searchDepth: 19, filterStrength: 64, modeIndex: 1 },
  4: { searchDepth: 20, filterStrength: 64, modeIndex: 1 },
  5: { searchDepth: 21, filterStrength: 128, modeIndex: 1 },
  6: { searchDepth: 22, filterStrength: 128, modeIndex: 1 },
  7: { searchDepth: 23, filterStrength: 128, modeIndex: 1 },
  8: { searchDepth: 24, filterStrength: 255, modeIndex: 1 },
  9: { searchDepth: 25, filterStrength: 255, modeIndex: 1 }
};
var LZMA = class {
  #encoder = new Encoder();
  #decoder = new Decoder();
  compress(data, mode = 5) {
    const inputData = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    const output = new OutputBuffer(Math.max(32, Math.ceil(inputData.length * 1.2)));
    const input = new InputBuffer(inputData);
    this.#encoder.compress(input, output, MODES[mode]);
    const result = output.toArray();
    return new Int8Array(result.buffer, result.byteOffset, result.byteLength);
  }
  compressString(data, mode = 5) {
    return this.compress(new Uint8Array(this.#encodeString(data)), mode);
  }
  decompress(bytearray) {
    const inputData = bytearray instanceof ArrayBuffer ? new Uint8Array(bytearray) : bytearray;
    const output = new OutputBuffer(Math.max(32, inputData.length * 2));
    const input = new InputBuffer(inputData);
    this.#decoder.decompress(input, output);
    return output.toArray();
  }
  decompressString(bytearray) {
    const decodedByteArray = this.decompress(bytearray);
    const result = this.#decodeUTF8(decodedByteArray);
    if (typeof result === "string") {
      return result;
    }
    return String.fromCharCode(...result);
  }
  #encodeString(inputString) {
    const l = inputString.length;
    const chars = [];
    for (let i = 0; i < l; ++i) {
      chars[i] = inputString.charCodeAt(i);
    }
    const data = [];
    let elen = 0;
    for (let i = 0; i < l; ++i) {
      const ch = chars[i];
      if (ch >= 1 && ch <= 127) {
        data[elen++] = ch << 24 >> 24;
      } else if (!ch || ch >= 128 && ch <= 2047) {
        data[elen++] = (192 | ch >> 6 & 31) << 24 >> 24;
        data[elen++] = (128 | ch & 63) << 24 >> 24;
      } else {
        data[elen++] = (224 | ch >> 12 & 15) << 24 >> 24;
        data[elen++] = (128 | ch >> 6 & 63) << 24 >> 24;
        data[elen++] = (128 | ch & 63) << 24 >> 24;
      }
    }
    return data;
  }
  #decodeUTF8(utf) {
    let j = 0, x, y, z, l = utf.length, buf = [], charCodes = [];
    for (let i = 0; i < l; ++i, ++j) {
      x = utf[i] & 255;
      if (!(x & 128)) {
        if (!x)
          return utf;
        charCodes[j] = x;
      } else if ((x & 224) == 192) {
        if (i + 1 >= l)
          return String.fromCharCode(...utf);
        y = utf[++i] & 255;
        if ((y & 192) != 128)
          return String.fromCharCode(...utf);
        charCodes[j] = (x & 31) << 6 | y & 63;
      } else if ((x & 240) == 224) {
        if (i + 2 >= l)
          return utf;
        y = utf[++i] & 255;
        if ((y & 192) != 128)
          return utf;
        z = utf[++i] & 255;
        if ((z & 192) != 128)
          return utf;
        charCodes[j] = (x & 15) << 12 | (y & 63) << 6 | z & 63;
      } else {
        return utf;
      }
      if (j == 16383) {
        buf.push(String.fromCharCode.apply(String, charCodes));
        j = -1;
      }
    }
    if (j > 0) {
      charCodes.length = j;
      buf.push(String.fromCharCode.apply(String, charCodes));
    }
    return buf.join("");
  }
};

// node_modules/lzma1/lib/index.js
function decompress(data) {
  const input = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
  const decompressedData = new LZMA().decompress(input);
  return new Uint8Array(decompressedData);
}

// node_modules/unity-asset-reader/dist/index.mjs
var UnsupportedError = class extends Error {
  constructor(kind, found, hint) {
    super(`unsupported ${kind}: ${found}${hint ? ` (${hint})` : ""}`);
    this.name = "UnsupportedError";
    this.kind = kind;
    this.found = found;
  }
};
var CorruptError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "CorruptError";
  }
};
var ResourceNotFoundError = class extends Error {
  /**
   * @param path the path as the reference holds it
   * @param fileName its last component; empty when the path names no file,
   *   which upstream readers take to mean the data is inline in the object
   */
  constructor(path, fileName) {
    super(fileName ? `resource file ${fileName} is not loaded (referenced as ${path})` : `resource path "${path}" names no file: the data is inline in the object`);
    this.name = "ResourceNotFoundError";
    this.path = path;
    this.fileName = fileName;
  }
};
var MIN_MATCH = 4;
var NIBBLE_MAX = 15;
function decompressLz4(src, uncompressedSize) {
  if (!Number.isSafeInteger(uncompressedSize) || uncompressedSize < 0) {
    throw new CorruptError(`LZ4 uncompressed size ${uncompressedSize} is not a byte count`);
  }
  const dst = new Uint8Array(uncompressedSize);
  let srcPos = 0;
  let dstPos = 0;
  const nextByte = () => {
    const byte = src[srcPos++];
    if (byte === void 0) {
      throw new CorruptError(`LZ4 block ends after ${src.length} bytes, mid-sequence`);
    }
    return byte;
  };
  const overflow = (what, count2) => new CorruptError(`LZ4 ${what} of ${count2} bytes at ${dstPos} overflows the ${uncompressedSize}-byte output`);
  const extendLength = (length) => {
    if (length === NIBBLE_MAX) {
      let part;
      do {
        part = nextByte();
        length += part;
      } while (part === 255);
    }
    return length;
  };
  while (srcPos < src.length) {
    const token = nextByte();
    const litCount = extendLength(token >> 4);
    if (srcPos + litCount > src.length) {
      throw new CorruptError(`LZ4 literal run of ${litCount} bytes at ${srcPos} exceeds the ${src.length}-byte block`);
    }
    if (dstPos + litCount > dst.length)
      throw overflow("literal run", litCount);
    dst.set(src.subarray(srcPos, srcPos + litCount), dstPos);
    srcPos += litCount;
    dstPos += litCount;
    if (srcPos >= src.length)
      break;
    const low = nextByte();
    const high = nextByte();
    const offset = low | high << 8;
    const matchCount = extendLength(token & NIBBLE_MAX) + MIN_MATCH;
    if (offset === 0 || offset > dstPos) {
      throw new CorruptError(`LZ4 match offset ${offset} reaches outside the ${dstPos} bytes decoded so far`);
    }
    if (dstPos + matchCount > dst.length)
      throw overflow("match", matchCount);
    let matchPos = dstPos - offset;
    if (matchCount <= offset) {
      dst.set(dst.subarray(matchPos, matchPos + matchCount), dstPos);
      dstPos += matchCount;
    } else {
      for (let i = 0; i < matchCount; i++) {
        dst[dstPos++] = dst[matchPos++];
      }
    }
  }
  if (dstPos !== uncompressedSize) {
    throw new CorruptError(`LZ4 decompression error, write ${dstPos} bytes but expected ${uncompressedSize} bytes`);
  }
  return dst;
}
var HEADER_SIZE = 13;
var PROPS_SIZE = 5;
var MAX_PROPS_BYTE = 224;
var LZMA1_MAX_PROPS_BYTE = 127;
function lzmaDecompress(props5, data, uncompressedSize) {
  if (!Number.isSafeInteger(uncompressedSize) || uncompressedSize < 0) {
    throw new CorruptError(`LZMA uncompressed size ${uncompressedSize} is not a byte count`);
  }
  if (props5.length !== PROPS_SIZE) {
    throw new CorruptError(`LZMA properties are ${props5.length} bytes, expected ${PROPS_SIZE}`);
  }
  const packed = props5[0];
  if (packed > MAX_PROPS_BYTE) {
    throw new CorruptError(`LZMA properties byte ${hex8(packed)} is above the largest legal value ${hex8(MAX_PROPS_BYTE)} (lc 8, lp 4, pb 4)`);
  }
  if (packed > LZMA1_MAX_PROPS_BYTE) {
    const lc = packed % 9;
    const rest = Math.floor(packed / 9);
    throw new UnsupportedError("LZMA properties byte", `${hex8(packed)} (lc ${lc}, lp ${rest % 5}, pb ${Math.floor(rest / 5)})`, "the bundled decoder only reads properties below 0x80; open an issue with a sample");
  }
  const container = new Uint8Array(HEADER_SIZE + data.length);
  container.set(props5);
  new DataView(container.buffer).setBigUint64(PROPS_SIZE, BigInt(uncompressedSize), true);
  container.set(data, HEADER_SIZE);
  let out;
  try {
    out = decompress(container);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new CorruptError(`LZMA stream of ${data.length} bytes failed to decode: ${reason}`);
  }
  if (out.length !== uncompressedSize) {
    throw new CorruptError(`LZMA decompression error, write ${out.length} bytes but expected ${uncompressedSize} bytes`);
  }
  return out;
}
function hex8(value) {
  return `0x${value.toString(16).padStart(2, "0")}`;
}
var MAX_C_STRING = 32767;
var utf8;
function decodeUtf8(bytes) {
  if (!utf8)
    utf8 = new TextDecoder("utf-8", { ignoreBOM: true });
  return utf8.decode(bytes);
}
var BinaryReader = class {
  /**
   * @param data bytes to read; kept by reference, never copied
   * @param endian initial byte order, big-endian like upstream's default
   */
  constructor(data, endian = "big") {
    this.offset = 0;
    this.bytes = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    this.little = endian === "little";
  }
  /** Byte order used by every multi-byte read; assignable mid-file. */
  get endian() {
    return this.little ? "little" : "big";
  }
  set endian(value) {
    this.little = value === "little";
  }
  /**
   * Offset of the next byte to read.
   *
   * @throws {RangeError} when set to something that is not a usable offset at
   * all: negative, fractional, or 2^53 and above, which a `number` cannot hold
   * exactly (D9)
   * @throws {CorruptError} when the offset is a fine number but points past the
   * end of the data
   */
  get position() {
    return this.offset;
  }
  set position(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`offset ${value} is not a whole number in 0..2^53; offsets and sizes are numbers (D9)`);
    }
    if (value > this.bytes.length) {
      throw new CorruptError(`offset ${value} is past the end of ${this.bytes.length} bytes`);
    }
    this.offset = value;
  }
  /** Total number of bytes available to this reader. */
  get length() {
    return this.bytes.length;
  }
  /** Bytes between {@link position} and the end. */
  get remaining() {
    return this.bytes.length - this.offset;
  }
  /** Reads one unsigned byte. @throws {CorruptError} past the end */
  readUInt8() {
    return this.view.getUint8(this.take(1));
  }
  /** Reads one signed byte. @throws {CorruptError} past the end */
  readInt8() {
    return this.view.getInt8(this.take(1));
  }
  /** Reads a 16-bit unsigned integer. @throws {CorruptError} past the end */
  readUInt16() {
    return this.view.getUint16(this.take(2), this.little);
  }
  /** Reads a 16-bit signed integer. @throws {CorruptError} past the end */
  readInt16() {
    return this.view.getInt16(this.take(2), this.little);
  }
  /** Reads a 32-bit unsigned integer. @throws {CorruptError} past the end */
  readUInt32() {
    return this.view.getUint32(this.take(4), this.little);
  }
  /** Reads a 32-bit signed integer. @throws {CorruptError} past the end */
  readInt32() {
    return this.view.getInt32(this.take(4), this.little);
  }
  /**
   * Reads a 64-bit unsigned integer as `bigint` (D9), exact above 2^53.
   *
   * @throws {CorruptError} past the end
   */
  readUInt64() {
    return this.view.getBigUint64(this.take(8), this.little);
  }
  /**
   * Reads a 64-bit signed integer as `bigint` (D9), exact above 2^53.
   *
   * @throws {CorruptError} past the end
   */
  readInt64() {
    return this.view.getBigInt64(this.take(8), this.little);
  }
  /** Reads a 32-bit float. @throws {CorruptError} past the end */
  readFloat32() {
    return this.view.getFloat32(this.take(4), this.little);
  }
  /** Reads a 64-bit float. @throws {CorruptError} past the end */
  readFloat64() {
    return this.view.getFloat64(this.take(8), this.little);
  }
  /**
   * Reads `count` bytes as a zero-copy view aliasing the input buffer (R7).
   *
   * Writing through the returned view writes through to the input, and the view
   * keeps the whole input buffer alive; copy it if you need either avoided.
   *
   * @param count how many bytes to take
   * @returns a `subarray`, never a `slice`
   * @throws {RangeError} when `count` is negative or not an integer below 2^53
   * @throws {CorruptError} when fewer than `count` bytes remain
   */
  readBytes(count2) {
    if (!Number.isSafeInteger(count2) || count2 < 0) {
      throw new RangeError(`byte count ${count2} is not an integer in 0..2^53`);
    }
    const start = this.take(count2);
    return this.bytes.subarray(start, start + count2);
  }
  /**
   * Reads `count` bytes as UTF-8 text, without a terminator or a length prefix
   * (upstream `Encoding.UTF8.GetString(reader.ReadBytes(count))`).
   *
   * Used by the containers that store a path as an explicit length followed by
   * that many bytes, such as `WebFile`.
   *
   * @param count how many bytes of text to take
   * @throws {RangeError} when `count` is negative or not an integer below 2^53
   * @throws {CorruptError} when fewer than `count` bytes remain
   */
  readString(count2) {
    return decodeUtf8(this.readBytes(count2));
  }
  /**
   * Skips padding up to the next multiple of `alignment` (upstream
   * `AlignStream`, default 4).
   *
   * Unlike upstream, which can leave a stream position past its end, this stops
   * at the end of the data: there is no padding beyond it, and the next read
   * reports the truncation instead.
   *
   * @param alignment boundary in bytes, positive
   * @throws {RangeError} when `alignment` is not a positive integer
   */
  align(alignment = 4) {
    if (!Number.isInteger(alignment) || alignment < 1) {
      throw new RangeError(`alignment ${alignment} is not a positive integer`);
    }
    const mod = this.offset % alignment;
    if (mod !== 0) {
      this.offset = Math.min(this.offset + (alignment - mod), this.bytes.length);
    }
  }
  /**
   * Reads Unity's length-prefixed string: an `Int32` byte count, that many
   * UTF-8 bytes, then padding to the next 4-byte boundary (upstream
   * `ReadAlignedString`).
   *
   * A length that is zero, negative or longer than what remains yields `""` and
   * still aligns, as upstream does - Unity writes such lengths for empty fields.
   *
   * @throws {CorruptError} when the length prefix itself runs past the end
   */
  readAlignedString() {
    const length = this.readInt32();
    let result = "";
    if (length > 0 && length <= this.remaining) {
      result = decodeUtf8(this.readBytes(length));
    }
    this.align(4);
    return result;
  }
  /**
   * Reads a NUL-terminated UTF-8 C string (upstream `ReadStringToNull`).
   *
   * The terminator is consumed when found. Hitting `maxLength` or the end of
   * the data stops without one, matching upstream rather than throwing.
   *
   * @param maxLength most bytes of text to accept, excluding the terminator
   * @returns the text, without the terminator
   */
  readStringToNull(maxLength = MAX_C_STRING) {
    const start = this.offset;
    const limit2 = Math.min(this.bytes.length, start + Math.max(maxLength, 0));
    let end = start;
    while (end < limit2 && this.bytes[end] !== 0)
      end++;
    const text = decodeUtf8(this.bytes.subarray(start, end));
    this.offset = end < limit2 && this.bytes[end] === 0 ? end + 1 : end;
    return text;
  }
  /**
   * Reserves `size` bytes and advances past them.
   *
   * @returns the offset the caller should read from
   */
  take(size) {
    const start = this.offset;
    if (size > this.bytes.length - start) {
      throw new CorruptError(`read of ${size} bytes at offset ${start} runs past the end: ${this.bytes.length - start} of ${this.bytes.length} bytes remain`);
    }
    this.offset = start + size;
    return start;
  }
};
var SIGNATURE_MAX_LENGTH$2 = 20;
var UNCOMPRESSED_DATA_HASH_SIZE = 16;
var ArchiveFlags = {
  /** Low six bits: which codec compressed the blocks info. */
  CompressionTypeMask: 63,
  /** Blocks info sits at the end of the file instead of after the header. */
  BlocksInfoAtTheEnd: 128,
  /**
   * 2020.3.34 / 2021.3.2 / 2022.1.1 and later: the data blocks start on a
   * 16-byte boundary. Older editors wrote the same bit to mean "uses
   * AssetBundle encryption"; {@link usesOldArchiveFlags} tells the two apart.
   */
  BlockInfoNeedPaddingAtStart: 512,
  /**
   * AssetBundle encryption on a 2020.3.34 / 2021.3.2 / 2022.1.1 or later
   * bundle: Unity moved the bit from 0x400 to 0x1000, and UnityCN builds reuse
   * 0x400 for their own scheme, so both are refused. The composite is UnityPy's
   * (`ArchiveFlags.UsesAssetBundleEncryption = 0x1400`); AssetStudio's own enum
   * stops at `UnityCNEncryption = 0x400`.
   */
  EncryptionMask: 5120,
  /**
   * The same on an older bundle, where 0x200 is the encryption bit
   * (UnityPy `ArchiveFlagsOld.UsesAssetBundleEncryption`). 0x400 and 0x1000
   * stay in the mask: neither has another meaning in that editor range, and
   * dropping them would turn bundles this reader refuses today into bundles it
   * hands to the codecs.
   */
  OldEncryptionMask: 5632
};
var BLOCK_COMPRESSION_TYPE_MASK = 63;
var LEGACY_HASH_SIZE = 16;
var LZMA_PROPS_SIZE = 5;
var LEGACY_LZMA_HEADER_SIZE = LZMA_PROPS_SIZE + 8;
var COMPRESSION_NAMES = ["none", "LZMA", "LZ4", "LZ4HC", "LZHAM", "zstd"];
var CompressionType = {
  None: 0,
  Lzma: 1,
  Lz4: 2,
  Lz4HC: 3
};
var MAX_BLOCKS_BYTES = 2147483647;
function readBundle(data) {
  const reader = new BinaryReader(data, "big");
  const base = {
    signature: reader.readStringToNull(SIGNATURE_MAX_LENGTH$2),
    version: reader.readUInt32(),
    unityVersion: reader.readStringToNull(),
    unityRevision: reader.readStringToNull()
  };
  if (base.signature === "UnityArchive") {
    throw new UnsupportedError("container", base.signature, "no upstream implementation to port");
  }
  const legacy = base.signature === "UnityWeb" || base.signature === "UnityRaw";
  if (!legacy && base.signature !== "UnityFS") {
    throw new UnsupportedError("container", base.signature || "(none)", "not a Unity bundle");
  }
  return legacy && base.version !== 6 ? readLegacyBundle(reader, base) : readArchiveBundle(reader, base, legacy);
}
function readArchiveBundle(reader, base, legacy) {
  const header = {
    ...base,
    size: toSize(reader.readInt64(), "bundle size"),
    compressedBlocksInfoSize: reader.readUInt32(),
    uncompressedBlocksInfoSize: reader.readUInt32(),
    flags: reader.readUInt32()
  };
  if (legacy)
    reader.readUInt8();
  const version = parseVersion(header.unityRevision);
  const mask = usesOldArchiveFlags(version) ? ArchiveFlags.OldEncryptionMask : ArchiveFlags.EncryptionMask;
  const encryption = header.flags & mask;
  if (encryption !== 0) {
    throw new UnsupportedError("archive flag", `0x${encryption.toString(16)}`, "the archive is encrypted");
  }
  if (namesNoEditor(version) && (header.flags & ArchiveFlags.BlockInfoNeedPaddingAtStart) !== 0) {
    return readStrippedPadded(reader, header, version);
  }
  const { blocks, nodes } = readBlocksInfoAndDirectory(reader, header, version);
  const blocksData = readBlocks(reader, blocks);
  return { header, blocks, files: readFiles(nodes, blocksData) };
}
function readStrippedPadded(reader, header, version) {
  let layout;
  try {
    layout = readBlocksInfoAndDirectory(reader, header, version);
    let end = reader.position;
    for (const block of layout.blocks)
      end += block.compressedSize;
    const atTheEnd = (header.flags & ArchiveFlags.BlocksInfoAtTheEnd) !== 0;
    const expected = header.size - (atTheEnd ? header.compressedBlocksInfoSize : 0);
    if (end !== expected) {
      throw new CorruptError(`data blocks end at ${end} but the header puts the end at ${expected}`);
    }
  } catch (error) {
    if (!(error instanceof CorruptError))
      throw error;
    throw new UnsupportedError("archive flag", "0x200", `revision "${header.unityRevision}" names no editor and the bundle does not read with 0x200 as block padding (${error.message}); before 2020.3.34 / 2021.3.2 / 2022.1.1 the bit meant AssetBundle encryption`);
  }
  return {
    header,
    blocks: layout.blocks,
    files: readFiles(layout.nodes, readBlocks(reader, layout.blocks))
  };
}
function readLegacyBundle(reader, base) {
  if (base.version >= 4) {
    reader.readBytes(LEGACY_HASH_SIZE);
    reader.readUInt32();
  }
  reader.readUInt32();
  const headerSize = reader.readUInt32();
  reader.readUInt32();
  let compressedSize;
  for (let i = count(reader.readInt32(), "level"); i > 0; i--) {
    compressedSize = reader.readUInt32();
    reader.readUInt32();
  }
  if (compressedSize === void 0) {
    throw new CorruptError("legacy bundle declares no levels, so it holds no files");
  }
  if (base.version >= 2)
    reader.readUInt32();
  if (base.version >= 3)
    reader.readUInt32();
  const header = {
    ...base,
    size: headerSize,
    // This layout has no blocks info and no flags word: the one level holds the
    // directory and the file data together. Upstream leaves the three fields at
    // zero rather than inventing values for them, and so does this.
    compressedBlocksInfoSize: 0,
    uncompressedBlocksInfoSize: 0,
    flags: 0
  };
  reader.position = headerSize;
  const stored = reader.readBytes(compressedSize);
  const blocksData = base.signature === "UnityWeb" ? decompressLegacyLzma(stored) : stored;
  const info = new BinaryReader(blocksData, "big");
  const nodes = [];
  for (let i = count(info.readInt32(), "directory node"); i > 0; i--) {
    nodes.push({
      path: info.readStringToNull(),
      offset: info.readUInt32(),
      size: info.readUInt32(),
      flags: 0
    });
  }
  return { header, blocks: [], files: readFiles(nodes, blocksData) };
}
function decompressLegacyLzma(stream) {
  const head = new BinaryReader(stream, "little");
  const props = head.readBytes(LZMA_PROPS_SIZE);
  const size = toSize(head.readUInt64(), "legacy LZMA uncompressed size");
  if (size > MAX_BLOCKS_BYTES) {
    throw new UnsupportedError("bundle size", size, `above the ${MAX_BLOCKS_BYTES} byte buffer limit`);
  }
  return lzmaDecompress(props, stream.subarray(LEGACY_LZMA_HEADER_SIZE), size);
}
function readBlocksInfoAndDirectory(reader, header, version) {
  if (header.version >= 7 || version[0] === 2019 && !isBefore(version, 2019, 4, 15)) {
    reader.align(16);
  }
  const start = reader.position;
  let blocksInfoBytes;
  if ((header.flags & ArchiveFlags.BlocksInfoAtTheEnd) !== 0) {
    const infoStart = reader.length - header.compressedBlocksInfoSize;
    if (infoStart < start) {
      throw new CorruptError(`blocks info of ${header.compressedBlocksInfoSize} bytes does not fit before the end of ${reader.length} bytes`);
    }
    reader.position = infoStart;
    blocksInfoBytes = reader.readBytes(header.compressedBlocksInfoSize);
    reader.position = start;
  } else {
    blocksInfoBytes = reader.readBytes(header.compressedBlocksInfoSize);
  }
  const info = new BinaryReader(decompress2(header.flags & ArchiveFlags.CompressionTypeMask, blocksInfoBytes, header.uncompressedBlocksInfoSize, "blocks info"), "big");
  info.readBytes(UNCOMPRESSED_DATA_HASH_SIZE);
  const blocks = [];
  for (let i = count(info.readInt32(), "storage block"); i > 0; i--) {
    blocks.push({
      uncompressedSize: info.readUInt32(),
      compressedSize: info.readUInt32(),
      flags: info.readUInt16()
    });
  }
  const nodes = [];
  for (let i = count(info.readInt32(), "directory node"); i > 0; i--) {
    nodes.push({
      offset: toSize(info.readInt64(), "node offset"),
      size: toSize(info.readInt64(), "node size"),
      flags: info.readUInt32(),
      path: info.readStringToNull()
    });
  }
  if (!usesOldArchiveFlags(version) && (header.flags & ArchiveFlags.BlockInfoNeedPaddingAtStart) !== 0) {
    reader.align(16);
  }
  return { blocks, nodes };
}
function readBlocks(reader, blocks) {
  let total = 0;
  for (const block of blocks)
    total += block.uncompressedSize;
  if (total > MAX_BLOCKS_BYTES) {
    throw new UnsupportedError("bundle size", total, `above the ${MAX_BLOCKS_BYTES} byte buffer limit`);
  }
  const blocksData = new Uint8Array(total);
  let written = 0;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const chunk2 = decompress2(block.flags & BLOCK_COMPRESSION_TYPE_MASK, reader.readBytes(block.compressedSize), block.uncompressedSize, `block ${i}`);
    blocksData.set(chunk2, written);
    written += block.uncompressedSize;
  }
  return blocksData;
}
function readFiles(nodes, blocksData) {
  return nodes.map((node) => {
    const end = node.offset + node.size;
    if (end > blocksData.length) {
      throw new CorruptError(`node "${node.path}" ends at ${end} but the bundle holds ${blocksData.length} bytes of blocks`);
    }
    return { path: node.path, data: blocksData.subarray(node.offset, end), flags: node.flags };
  });
}
function decompress2(type, src, uncompressedSize, where) {
  const out = decode(type, src, uncompressedSize);
  if (out.length !== uncompressedSize) {
    throw new CorruptError(`${where} wrote ${out.length} bytes but expected ${uncompressedSize} bytes`);
  }
  return out;
}
function decode(type, src, uncompressedSize) {
  switch (type) {
    case CompressionType.None:
      return src;
    case CompressionType.Lzma:
      return lzmaDecompress(src.subarray(0, LZMA_PROPS_SIZE), src.subarray(LZMA_PROPS_SIZE), uncompressedSize);
    // LZ4HC only changes how the compressor searches; the blocks decode
    // identically, so there is no separate path (plan §1).
    case CompressionType.Lz4:
    case CompressionType.Lz4HC:
      return decompressLz4(src, uncompressedSize);
    default:
      throw new UnsupportedError("compression type", COMPRESSION_NAMES[type] ?? type);
  }
}
function parseVersion(revision) {
  const parsed = [0, 0, 0];
  let part = 0;
  let value = -1;
  for (let i = 0; i < revision.length && part < parsed.length; i++) {
    const digit = revision.charCodeAt(i) - 48;
    if (digit >= 0 && digit <= 9) {
      value = (value < 0 ? 0 : value) * 10 + digit;
    } else if (value >= 0) {
      parsed[part++] = value;
      value = -1;
    }
  }
  if (value >= 0 && part < parsed.length)
    parsed[part] = value;
  return parsed;
}
function namesNoEditor(version) {
  return version[0] === 0;
}
function isBefore(version, major, minor, build) {
  if (version[0] !== major)
    return version[0] < major;
  if (version[1] !== minor)
    return version[1] < minor;
  return version[2] < build;
}
function usesOldArchiveFlags(version) {
  switch (version[0]) {
    case 0:
      return false;
    case 2020:
      return isBefore(version, 2020, 3, 34);
    case 2021:
      return isBefore(version, 2021, 3, 2);
    case 2022:
      return isBefore(version, 2022, 1, 1);
    default:
      return version[0] < 2020;
  }
}
function toSize(value, what) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CorruptError(`${what} ${value} is not a byte count below 2^53`);
  }
  return Number(value);
}
function count(value, what) {
  if (value < 0)
    throw new CorruptError(`${what} count ${value} is negative`);
  return value;
}
var UNSUPPORTED = {
  UnityArchive: "no upstream implementation to port",
  brotli: "no brotli decoder",
  zip: "extract the archive first",
  resource: "raw asset bytes, not a container"
};
var SIGNATURE_MAX_LENGTH$1 = 20;
var GZIP_MAGIC = [31, 139];
var BROTLI_MAGIC = [98, 114, 111, 116, 108, 105];
var BROTLI_MAGIC_OFFSET = 32;
var ZIP_MAGIC = [80, 75, 3, 4];
var ZIP_SPANNED_MAGIC = [80, 75, 7, 8];
var SERIALIZED_MIN_LENGTH = 20;
var SERIALIZED_LARGE_MIN_LENGTH = 48;
function hasMagic(data, magic, offset = 0) {
  return data.length >= offset + magic.length && magic.every((byte, i) => data[offset + i] === byte);
}
function readSignature(data) {
  let end = 0;
  while (end < SIGNATURE_MAX_LENGTH$1 && end < data.length && data[end] !== 0)
    end++;
  return String.fromCharCode(...data.subarray(0, end));
}
function isSerializedFile(data) {
  const length = data.length;
  if (length < SERIALIZED_MIN_LENGTH)
    return false;
  const view2 = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let fileSize = BigInt(view2.getUint32(4));
  const version = view2.getUint32(8);
  let dataOffset = BigInt(view2.getUint32(12));
  if (version >= 22) {
    if (length < SERIALIZED_LARGE_MIN_LENGTH)
      return false;
    fileSize = view2.getBigInt64(24);
    dataOffset = view2.getBigInt64(32);
  }
  if (fileSize !== BigInt(length))
    return false;
  return dataOffset <= BigInt(length);
}
function detectFileType(data) {
  switch (readSignature(data)) {
    case "UnityFS":
      return "UnityFS";
    case "UnityWeb":
      return "UnityWeb";
    case "UnityRaw":
      return "UnityRaw";
    case "UnityArchive":
      return "UnityArchive";
    case "UnityWebData1.0":
      return "UnityWebData";
  }
  if (hasMagic(data, GZIP_MAGIC))
    return "gzip";
  if (hasMagic(data, BROTLI_MAGIC, BROTLI_MAGIC_OFFSET))
    return "brotli";
  if (isSerializedFile(data))
    return "serialized";
  if (hasMagic(data, ZIP_MAGIC) || hasMagic(data, ZIP_SPANNED_MAGIC))
    return "zip";
  return "resource";
}
function detectContainer(data) {
  const type = detectFileType(data);
  if (isUnsupported(type))
    throw new UnsupportedError("container", type, UNSUPPORTED[type]);
  return type;
}
function isUnsupported(type) {
  return type in UNSUPPORTED;
}
var SIGNATURE = "UnityWebData1.0";
var SIGNATURE_MAX_LENGTH = 20;
function readWebFile(data) {
  const reader = new BinaryReader(data, "little");
  const signature = reader.readStringToNull(SIGNATURE_MAX_LENGTH);
  if (signature !== SIGNATURE) {
    throw new UnsupportedError("container", signature || "(none)", `expected ${SIGNATURE}`);
  }
  const headerLength = reader.readInt32();
  if (headerLength < reader.position) {
    throw new CorruptError(`web file header of ${headerLength} bytes ends before its own ${reader.position} byte signature`);
  }
  const files = [];
  while (reader.position < headerLength) {
    const offset = reader.readInt32();
    const length = reader.readInt32();
    const pathLength = reader.readInt32();
    if (pathLength < 0) {
      throw new CorruptError(`web file path length ${pathLength} is negative`);
    }
    const path = reader.readString(pathLength);
    files.push({ path, data: cut(data, path, offset, length), flags: 0 });
  }
  return { signature, files };
}
function cut(data, path, offset, length) {
  const end = offset + length;
  if (offset < 0 || length < 0 || end > data.length) {
    throw new CorruptError(`web file "${path}" spans ${offset}..${end} but the file holds ${data.length} bytes`);
  }
  return data.subarray(offset, end);
}
var table;
function makeTable() {
  const t2 = new Uint32Array(256);
  for (let n2 = 0; n2 < 256; n2++) {
    let c = n2;
    for (let k = 0; k < 8; k++)
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    t2[n2] = c >>> 0;
  }
  return t2;
}
function crc32(bytes, start = 0, end = bytes.length) {
  const t2 = table ?? (table = makeTable());
  let crc = 4294967295;
  for (let i = start; i < end; i++)
    crc = t2[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
  return (crc ^ 4294967295) >>> 0;
}
var BuildTarget = {
  NoTarget: -2,
  AnyPlayer: -1,
  ValidPlayer: 1,
  StandaloneOSX: 2,
  StandaloneOSXPPC: 3,
  StandaloneOSXIntel: 4,
  StandaloneWindows: 5,
  WebPlayer: 6,
  WebPlayerStreamed: 7,
  Wii: 8,
  iOS: 9,
  PS3: 10,
  XBOX360: 11,
  Broadcom: 12,
  Android: 13,
  StandaloneGLESEmu: 14,
  StandaloneGLES20Emu: 15,
  NaCl: 16,
  StandaloneLinux: 17,
  FlashPlayer: 18,
  StandaloneWindows64: 19,
  WebGL: 20,
  WSAPlayer: 21,
  StandaloneLinux64: 24,
  StandaloneLinuxUniversal: 25,
  WP8Player: 26,
  StandaloneOSXIntel64: 27,
  BlackBerry: 28,
  Tizen: 29,
  PSP2: 30,
  PS4: 31,
  PSM: 32,
  XboxOne: 33,
  SamsungTV: 34,
  N3DS: 35,
  WiiU: 36,
  tvOS: 37,
  Switch: 38,
  Lumin: 39,
  Stadia: 40,
  CloudRendering: 41,
  GameCoreXboxSeries: 42,
  GameCoreXboxOne: 43,
  PS5: 44,
  EmbeddedLinux: 45,
  QNX: 46,
  UnknownPlatform: 9999
};
var KNOWN = new Set(Object.values(BuildTarget));
function toBuildTarget(value) {
  return KNOWN.has(value) ? value : BuildTarget.UnknownPlatform;
}
var SerializedFileFormatVersion = {
  /** Upstream's marker for "too old to read"; nothing below 2 is parsed. */
  Unsupported: 1,
  Unknown_2: 2,
  Unknown_3: 3,
  /** 1.2.0 to 2.0.0 */
  Unknown_5: 5,
  /** 2.1.0 to 2.6.1 */
  Unknown_6: 6,
  /** 3.0.0b */
  Unknown_7: 7,
  /** 3.0.0 to 3.4.2 */
  Unknown_8: 8,
  /** 3.5.0 to 4.7.2 */
  Unknown_9: 9,
  /** 5.0.0aunk1 */
  Unknown_10: 10,
  /** 5.0.0aunk2 */
  HasScriptTypeIndex: 11,
  /** 5.0.0aunk3 */
  Unknown_12: 12,
  /** 5.0.0aunk4 */
  HasTypeTreeHashes: 13,
  /** 5.0.0unk */
  Unknown_14: 14,
  /** 5.0.1 to 5.4.0 */
  SupportsStrippedObject: 15,
  /** 5.5.0a */
  RefactoredClassId: 16,
  /** 5.5.0unk to 2018.4 */
  RefactorTypeData: 17,
  /** 2019.1a */
  RefactorShareableTypeTreeData: 18,
  /** 2019.1unk */
  TypeTreeNodeWithTypeFlags: 19,
  /** 2019.2 */
  SupportsRefObject: 20,
  /** 2019.3 to 2019.4 */
  StoresTypeDependencies: 21,
  /** 2020.1 to 6000.5 */
  LargeFilesSupport: 22,
  /** 6000.6+: content hash, serialized blob size and mhtt header (UnityPy). */
  TypeTreeWithHeader: 23
};
var ClassID = {
  UnknownType: -1,
  Object: 0,
  GameObject: 1,
  Component: 2,
  LevelGameManager: 3,
  Transform: 4,
  TimeManager: 5,
  GlobalGameManager: 6,
  Behaviour: 8,
  GameManager: 9,
  AudioManager: 11,
  ParticleAnimator: 12,
  InputManager: 13,
  EllipsoidParticleEmitter: 15,
  Pipeline: 17,
  EditorExtension: 18,
  Physics2DSettings: 19,
  Camera: 20,
  Material: 21,
  MeshRenderer: 23,
  Renderer: 25,
  ParticleRenderer: 26,
  Texture: 27,
  Texture2D: 28,
  OcclusionCullingSettings: 29,
  GraphicsSettings: 30,
  MeshFilter: 33,
  OcclusionPortal: 41,
  Mesh: 43,
  Skybox: 45,
  QualitySettings: 47,
  Shader: 48,
  TextAsset: 49,
  Rigidbody2D: 50,
  Physics2DManager: 51,
  Collider2D: 53,
  Rigidbody: 54,
  PhysicsManager: 55,
  Collider: 56,
  Joint: 57,
  CircleCollider2D: 58,
  HingeJoint: 59,
  PolygonCollider2D: 60,
  BoxCollider2D: 61,
  PhysicsMaterial2D: 62,
  MeshCollider: 64,
  BoxCollider: 65,
  CompositeCollider2D: 66,
  EdgeCollider2D: 68,
  CapsuleCollider2D: 70,
  ComputeShader: 72,
  AnimationClip: 74,
  ConstantForce: 75,
  WorldParticleCollider: 76,
  TagManager: 78,
  AudioListener: 81,
  AudioSource: 82,
  AudioClip: 83,
  RenderTexture: 84,
  CustomRenderTexture: 86,
  MeshParticleEmitter: 87,
  ParticleEmitter: 88,
  Cubemap: 89,
  Avatar: 90,
  AnimatorController: 91,
  GUILayer: 92,
  RuntimeAnimatorController: 93,
  ScriptMapper: 94,
  Animator: 95,
  TrailRenderer: 96,
  DelayedCallManager: 98,
  TextMesh: 102,
  RenderSettings: 104,
  Light: 108,
  CGProgram: 109,
  BaseAnimationTrack: 110,
  Animation: 111,
  MonoBehaviour: 114,
  MonoScript: 115,
  MonoManager: 116,
  Texture3D: 117,
  NewAnimationTrack: 118,
  Projector: 119,
  LineRenderer: 120,
  Flare: 121,
  Halo: 122,
  LensFlare: 123,
  FlareLayer: 124,
  HaloLayer: 125,
  NavMeshAreas: 126,
  NavMeshProjectSettings: 126,
  HaloManager: 127,
  Font: 128,
  PlayerSettings: 129,
  NamedObject: 130,
  GUITexture: 131,
  GUIText: 132,
  GUIElement: 133,
  PhysicMaterial: 134,
  SphereCollider: 135,
  CapsuleCollider: 136,
  SkinnedMeshRenderer: 137,
  FixedJoint: 138,
  RaycastCollider: 140,
  BuildSettings: 141,
  AssetBundle: 142,
  CharacterController: 143,
  CharacterJoint: 144,
  SpringJoint: 145,
  WheelCollider: 146,
  ResourceManager: 147,
  NetworkView: 148,
  NetworkManager: 149,
  PreloadData: 150,
  MovieTexture: 152,
  ConfigurableJoint: 153,
  TerrainCollider: 154,
  MasterServerInterface: 155,
  TerrainData: 156,
  LightmapSettings: 157,
  WebCamTexture: 158,
  EditorSettings: 159,
  InteractiveCloth: 160,
  ClothRenderer: 161,
  EditorUserSettings: 162,
  SkinnedCloth: 163,
  AudioReverbFilter: 164,
  AudioHighPassFilter: 165,
  AudioChorusFilter: 166,
  AudioReverbZone: 167,
  AudioEchoFilter: 168,
  AudioLowPassFilter: 169,
  AudioDistortionFilter: 170,
  SparseTexture: 171,
  AudioBehaviour: 180,
  AudioFilter: 181,
  WindZone: 182,
  Cloth: 183,
  SubstanceArchive: 184,
  ProceduralMaterial: 185,
  ProceduralTexture: 186,
  Texture2DArray: 187,
  CubemapArray: 188,
  OffMeshLink: 191,
  OcclusionArea: 192,
  Tree: 193,
  NavMeshObsolete: 194,
  NavMeshAgent: 195,
  NavMeshSettings: 196,
  LightProbesLegacy: 197,
  ParticleSystem: 198,
  ParticleSystemRenderer: 199,
  ShaderVariantCollection: 200,
  LODGroup: 205,
  BlendTree: 206,
  Motion: 207,
  NavMeshObstacle: 208,
  SortingGroup: 210,
  SpriteRenderer: 212,
  Sprite: 213,
  CachedSpriteAtlas: 214,
  ReflectionProbe: 215,
  ReflectionProbes: 216,
  Terrain: 218,
  LightProbeGroup: 220,
  AnimatorOverrideController: 221,
  CanvasRenderer: 222,
  Canvas: 223,
  RectTransform: 224,
  CanvasGroup: 225,
  BillboardAsset: 226,
  BillboardRenderer: 227,
  SpeedTreeWindAsset: 228,
  AnchoredJoint2D: 229,
  Joint2D: 230,
  SpringJoint2D: 231,
  DistanceJoint2D: 232,
  HingeJoint2D: 233,
  SliderJoint2D: 234,
  WheelJoint2D: 235,
  ClusterInputManager: 236,
  BaseVideoTexture: 237,
  NavMeshData: 238,
  AudioMixer: 240,
  AudioMixerController: 241,
  AudioMixerGroupController: 243,
  AudioMixerEffectController: 244,
  AudioMixerSnapshotController: 245,
  PhysicsUpdateBehaviour2D: 246,
  ConstantForce2D: 247,
  Effector2D: 248,
  AreaEffector2D: 249,
  PointEffector2D: 250,
  PlatformEffector2D: 251,
  SurfaceEffector2D: 252,
  BuoyancyEffector2D: 253,
  RelativeJoint2D: 254,
  FixedJoint2D: 255,
  FrictionJoint2D: 256,
  TargetJoint2D: 257,
  LightProbes: 258,
  LightProbeProxyVolume: 259,
  SampleClip: 271,
  AudioMixerSnapshot: 272,
  AudioMixerGroup: 273,
  NScreenBridge: 280,
  AssetBundleManifest: 290,
  UnityAdsManager: 292,
  RuntimeInitializeOnLoadManager: 300,
  CloudWebServicesManager: 301,
  UnityAnalyticsManager: 303,
  CrashReportManager: 304,
  PerformanceReportingManager: 305,
  UnityConnectSettings: 310,
  AvatarMask: 319,
  PlayableDirector: 320,
  VideoPlayer: 328,
  VideoClip: 329,
  ParticleSystemForceField: 330,
  SpriteMask: 331,
  WorldAnchor: 362,
  OcclusionCullingData: 363,
  MiHoYoGrassData: 601,
  MiHoYoGrassBlock: 603,
  MiHoYoGrassLand: 602,
  MiHoYoVegetationInteractor: 604,
  MiHoYoWindParameterConfigurator: 605,
  MiHoYoGrassGlobalConfigurator: 606,
  SmallestEditorClassID: 1e3,
  PrefabInstance: 1001,
  EditorExtensionImpl: 1002,
  AssetImporter: 1003,
  AssetDatabaseV1: 1004,
  Mesh3DSImporter: 1005,
  TextureImporter: 1006,
  ShaderImporter: 1007,
  ComputeShaderImporter: 1008,
  AudioImporter: 1020,
  HierarchyState: 1026,
  GUIDSerializer: 1027,
  AssetMetaData: 1028,
  DefaultAsset: 1029,
  DefaultImporter: 1030,
  TextScriptImporter: 1031,
  SceneAsset: 1032,
  NativeFormatImporter: 1034,
  MonoImporter: 1035,
  AssetServerCache: 1037,
  LibraryAssetImporter: 1038,
  ModelImporter: 1040,
  FBXImporter: 1041,
  TrueTypeFontImporter: 1042,
  MovieImporter: 1044,
  EditorBuildSettings: 1045,
  DDSImporter: 1046,
  InspectorExpandedState: 1048,
  AnnotationManager: 1049,
  PluginImporter: 1050,
  EditorUserBuildSettings: 1051,
  PVRImporter: 1052,
  ASTCImporter: 1053,
  KTXImporter: 1054,
  IHVImageFormatImporter: 1055,
  AnimatorStateTransition: 1101,
  AnimatorState: 1102,
  HumanTemplate: 1105,
  AnimatorStateMachine: 1107,
  PreviewAnimationClip: 1108,
  AnimatorTransition: 1109,
  SpeedTreeImporter: 1110,
  AnimatorTransitionBase: 1111,
  SubstanceImporter: 1112,
  LightmapParameters: 1113,
  LightingDataAsset: 1120,
  GISRaster: 1121,
  GISRasterImporter: 1122,
  CadImporter: 1123,
  SketchUpImporter: 1124,
  BuildReport: 1125,
  PackedAssets: 1126,
  VideoClipImporter: 1127,
  PlaneCullingOccluder: 1201,
  BakedCollisionData: 1202,
  ObjectInstanceCache: 1203,
  MiHoYoLodLoader: 1204,
  LODLevel: 1205,
  MiHoYoLodMeshGroup: 1206,
  MiHoYoInstanceColor: 1207,
  MiHoYoBinData: 1208,
  IndexObject: 1210,
  MiHoYoTextureStreamingPreloader: 1211,
  ActivationLogComponent: 2e3,
  MonoObject: 100003,
  Collision: 100004,
  Vector3f: 100005,
  RootMotionData: 100006,
  Collision2D: 100007,
  AudioMixerLiveUpdateFloat: 100008,
  AudioMixerLiveUpdateBool: 100009,
  Polygon2D: 100010,
  TilemapCollider2D: 19719996,
  AssetImporterLog: 41386430,
  VFXRenderer: 73398921,
  SerializableManagedRefTestClass: 76251197,
  Grid: 156049354,
  ScenesUsingAssets: 156483287,
  ArticulationBody: 171741748,
  Preset: 181963792,
  EmptyObject: 277625683,
  IConstraint: 285090594,
  TestObjectWithSpecialLayoutOne: 293259124,
  AssemblyDefinitionReferenceImporter: 294290339,
  SiblingDerived: 334799969,
  TestObjectWithSerializedMapStringNonAlignedStruct: 342846651,
  SubDerived: 367388927,
  AssetImportInProgressProxy: 369655926,
  PluginBuildInfo: 382020655,
  EditorProjectAccess: 426301858,
  PrefabImporter: 468431735,
  TestObjectWithSerializedArray: 478637458,
  TestObjectWithSerializedAnimationCurve: 478637459,
  TilemapRenderer: 483693784,
  ScriptableCamera: 488575907,
  SpriteAtlasAsset: 612988286,
  SpriteAtlasDatabase: 638013454,
  AudioBuildInfo: 641289076,
  CachedSpriteAtlasRuntimeData: 644342135,
  RendererFake: 646504946,
  AssemblyDefinitionReferenceAsset: 662584278,
  BuiltAssetBundleInfoSet: 668709126,
  SpriteAtlas: 687078895,
  RayTracingShaderImporter: 747330370,
  RayTracingShader: 825902497,
  LightingSettings: 850595691,
  PlatformModuleSetup: 877146078,
  VersionControlSettings: 890905787,
  AimConstraint: 895512359,
  VFXManager: 937362698,
  VisualEffectSubgraph: 994735392,
  VisualEffectSubgraphOperator: 994735403,
  VisualEffectSubgraphBlock: 994735404,
  LocalizationImporter: 1027052791,
  Derived: 1091556383,
  PropertyModificationsTargetTestObject: 1111377672,
  ReferencesArtifactGenerator: 1114811875,
  AssemblyDefinitionAsset: 1152215463,
  SceneVisibilityState: 1154873562,
  LookAtConstraint: 1183024399,
  SpriteAtlasImporter: 1210832254,
  MultiArtifactTestImporter: 1223240404,
  GameObjectRecorder: 1268269756,
  LightingDataAssetParent: 1325145578,
  PresetManager: 1386491679,
  TestObjectWithSpecialLayoutTwo: 1392443030,
  StreamingManager: 1403656975,
  LowerResBlitTexture: 1480428607,
  StreamingController: 1542919678,
  RenderPassAttachment: 1571458007,
  TestObjectVectorPairStringBool: 1628831178,
  GridLayout: 1742807556,
  AssemblyDefinitionImporter: 1766753193,
  ParentConstraint: 1773428102,
  FakeComponent: 1803986026,
  PositionConstraint: 1818360608,
  RotationConstraint: 1818360609,
  ScaleConstraint: 1818360610,
  Tilemap: 1839735485,
  PackageManifest: 1896753125,
  PackageManifestImporter: 1896753126,
  TerrainLayer: 1953259897,
  SpriteShapeRenderer: 1971053207,
  NativeObjectType: 1977754360,
  TestObjectWithSerializedMapStringBool: 1981279845,
  SerializableManagedHost: 1995898324,
  VisualEffectAsset: 2058629509,
  VisualEffectImporter: 2058629510,
  VisualEffectResource: 2058629511,
  VisualEffectObject: 2059678085,
  VisualEffect: 2083052967,
  LocalizationAsset: 2083778819,
  ScriptedImporter: 2089858483
};
var NAMES = new Map(Object.entries(ClassID).map(([name, id]) => [id, name]));
function classIdName(classId) {
  return NAMES.get(classId);
}
function readObject(reader) {
  reader.position = 0;
  if (reader.platform !== BuildTarget.NoTarget)
    return {};
  return { m_ObjectHideFlags: reader.readUInt32() };
}
function readPPtr(reader) {
  const m_FileID = reader.readInt32();
  const m_PathID = reader.format < SerializedFileFormatVersion.Unknown_14 ? BigInt(reader.readInt32()) : reader.readInt64();
  return { m_FileID, m_PathID };
}
function resolvePPtr(pptr, source, fileNamed) {
  const { m_FileID: fileId, m_PathID: pathId } = pptr;
  if (pathId === 0n || fileId < 0)
    return { status: "null" };
  let target = source;
  if (fileId !== 0) {
    const external = source.file.externals[fileId - 1];
    if (!external)
      return { status: "fileIdOutOfRange" };
    const found = fileNamed(external.fileName);
    if (!found)
      return { status: "fileNotLoaded", fileName: external.fileName };
    target = found;
  }
  const object = target.objects.get(pathId);
  return object ? { status: "found", object } : { status: "objectNotFound", fileName: target.name };
}
function atLeast([major, minor, patch], wantMajor, wantMinor, wantPatch = 0) {
  if (major !== wantMajor)
    return major > wantMajor;
  if (minor !== wantMinor)
    return minor > wantMinor;
  return patch >= wantPatch;
}
function patchFrom(version, major, minor, patch) {
  return version[0] === major && version[1] === minor && version[2] >= patch;
}
function readEditorExtension(reader) {
  const base = readObject(reader);
  if (reader.platform !== BuildTarget.NoTarget)
    return base;
  const { version } = reader;
  if (version.every((part) => part === 0)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: an editor file's prefab pointers depend on the Unity version, and this file does not record one`);
  }
  if (atLeast(version, 2018, 3)) {
    return {
      ...base,
      m_CorrespondingSourceObject: readPPtr(reader),
      m_PrefabInstance: readPPtr(reader),
      m_PrefabAsset: readPPtr(reader)
    };
  }
  if (atLeast(version, 2018, 2)) {
    return {
      ...base,
      m_CorrespondingSourceObject: readPPtr(reader),
      m_PrefabInternal: readPPtr(reader)
    };
  }
  if (atLeast(version, 3, 5)) {
    return { ...base, m_PrefabParentObject: readPPtr(reader), m_PrefabInternal: readPPtr(reader) };
  }
  if (atLeast(version, 3, 4))
    return { ...base, m_ExtensionPtr: readPPtr(reader) };
  throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: no known layout for an editor file's prefab pointers before 3.4`);
}
var COMMON_STRINGS = /* @__PURE__ */ new Map([
  [0, "AABB"],
  [5, "AnimationClip"],
  [19, "AnimationCurve"],
  [34, "AnimationState"],
  [49, "Array"],
  [55, "Base"],
  [60, "BitField"],
  [69, "bitset"],
  [76, "bool"],
  [81, "char"],
  [86, "ColorRGBA"],
  [96, "Component"],
  [106, "data"],
  [111, "deque"],
  [117, "double"],
  [124, "dynamic_array"],
  [138, "FastPropertyName"],
  [155, "first"],
  [161, "float"],
  [167, "Font"],
  [172, "GameObject"],
  [183, "Generic Mono"],
  [196, "GradientNEW"],
  [208, "GUID"],
  [213, "GUIStyle"],
  [222, "int"],
  [226, "list"],
  [231, "long long"],
  [241, "map"],
  [245, "Matrix4x4f"],
  [256, "MdFour"],
  [263, "MonoBehaviour"],
  [277, "MonoScript"],
  [288, "m_ByteSize"],
  [299, "m_Curve"],
  [307, "m_EditorClassIdentifier"],
  [331, "m_EditorHideFlags"],
  [349, "m_Enabled"],
  [359, "m_ExtensionPtr"],
  [374, "m_GameObject"],
  [387, "m_Index"],
  [395, "m_IsArray"],
  [405, "m_IsStatic"],
  [416, "m_MetaFlag"],
  [427, "m_Name"],
  [434, "m_ObjectHideFlags"],
  [452, "m_PrefabInternal"],
  [469, "m_PrefabParentObject"],
  [490, "m_Script"],
  [499, "m_StaticEditorFlags"],
  [519, "m_Type"],
  [526, "m_Version"],
  [536, "Object"],
  [543, "pair"],
  [548, "PPtr<Component>"],
  [564, "PPtr<GameObject>"],
  [581, "PPtr<Material>"],
  [596, "PPtr<MonoBehaviour>"],
  [616, "PPtr<MonoScript>"],
  [633, "PPtr<Object>"],
  [646, "PPtr<Prefab>"],
  [659, "PPtr<Sprite>"],
  [672, "PPtr<TextAsset>"],
  [688, "PPtr<Texture>"],
  [702, "PPtr<Texture2D>"],
  [718, "PPtr<Transform>"],
  [734, "Prefab"],
  [741, "Quaternionf"],
  [753, "Rectf"],
  [759, "RectInt"],
  [767, "RectOffset"],
  [778, "second"],
  [785, "set"],
  [789, "short"],
  [795, "size"],
  [800, "SInt16"],
  [807, "SInt32"],
  [814, "SInt64"],
  [821, "SInt8"],
  [827, "staticvector"],
  [840, "string"],
  [847, "TextAsset"],
  [857, "TextMesh"],
  [866, "Texture"],
  [874, "Texture2D"],
  [884, "Transform"],
  [894, "TypelessData"],
  [907, "UInt16"],
  [914, "UInt32"],
  [921, "UInt64"],
  [928, "UInt8"],
  [934, "unsigned int"],
  [947, "unsigned long long"],
  [966, "unsigned short"],
  [981, "vector"],
  [988, "Vector2f"],
  [997, "Vector3f"],
  [1006, "Vector4f"],
  [1015, "m_ScriptingClassIdentifier"],
  [1042, "Gradient"],
  [1051, "Type*"],
  [1057, "int2_storage"],
  [1070, "int3_storage"],
  [1083, "BoundsInt"],
  [1093, "m_CorrespondingSourceObject"],
  [1121, "m_PrefabInstance"],
  [1138, "m_PrefabAsset"],
  [1152, "FileSize"],
  [1161, "Hash128"],
  // Not in AssetStudio: newer editors, as UnityPy 1.25.3 lists them.
  [1169, "RenderingLayerMask"],
  [1188, "fixed_array"],
  [1200, "EntityId"],
  [1209, "LoadableObjectId"],
  [1226, "LoadableSceneId"]
]);
function commonString(offset) {
  return COMMON_STRINGS.get(offset) ?? String(offset);
}
var HASH_SIZE = 16;
var MONO_BEHAVIOUR = 114;
var COMMON_STRING_FLAG = 2147483648;
function readSerializedType(reader, format, enableTypeTree, isRefType) {
  const type = {
    classId: reader.readInt32(),
    isStrippedType: false,
    scriptTypeIndex: -1,
    nodes: null,
    stringBuffer: null,
    scriptId: null,
    oldTypeHash: null,
    typeDependencies: null,
    className: null,
    namespace: null,
    assemblyName: null
  };
  if (format >= SerializedFileFormatVersion.RefactoredClassId)
    type.isStrippedType = reader.readUInt8() !== 0;
  if (format >= SerializedFileFormatVersion.RefactorTypeData)
    type.scriptTypeIndex = reader.readInt16();
  if (format >= SerializedFileFormatVersion.HasTypeTreeHashes) {
    const isScript = isRefType && type.scriptTypeIndex >= 0 || format < SerializedFileFormatVersion.RefactoredClassId && type.classId < 0 || format >= SerializedFileFormatVersion.RefactoredClassId && type.classId === MONO_BEHAVIOUR;
    if (isScript)
      type.scriptId = reader.readBytes(HASH_SIZE);
    type.oldTypeHash = reader.readBytes(HASH_SIZE);
  }
  if (!enableTypeTree)
    return type;
  if (format >= SerializedFileFormatVersion.Unknown_12 || format === SerializedFileFormatVersion.Unknown_10) {
    let blobReader = reader;
    let blobOffset = reader.position;
    if (format >= SerializedFileFormatVersion.TypeTreeWithHeader) {
      reader.readBytes(HASH_SIZE);
      const size = readCount(reader, "type tree blob size");
      blobOffset = reader.position;
      blobReader = size === 0 ? null : new BinaryReader(reader.readBytes(size), reader.endian);
    }
    if (blobReader) {
      try {
        const blob = readTypeTreeBlob(blobReader, format);
        if (format >= SerializedFileFormatVersion.TypeTreeWithHeader && blobReader.remaining !== 0) {
          throw new CorruptError(`read ${blobReader.position} bytes, expected ${blobReader.length}`);
        }
        type.nodes = blob.nodes;
        type.stringBuffer = blob.stringBuffer;
      } catch (error) {
        if (format >= SerializedFileFormatVersion.TypeTreeWithHeader && error instanceof CorruptError) {
          error.message = `type tree blob at offset ${blobOffset}: ${error.message}`;
        }
        throw error;
      }
    }
  } else {
    type.nodes = readTypeTreeLegacy(reader, format);
  }
  if (format >= SerializedFileFormatVersion.StoresTypeDependencies) {
    if (isRefType) {
      type.className = reader.readStringToNull();
      type.namespace = reader.readStringToNull();
      type.assemblyName = reader.readStringToNull();
    } else {
      type.typeDependencies = readInt32Array(reader);
    }
  }
  return type;
}
function readTypeTreeLegacy(reader, format) {
  const nodes = [];
  const pending = [1];
  while (pending.length > 0) {
    const top = pending.length - 1;
    if (pending[top] === 0) {
      pending.pop();
      continue;
    }
    pending[top]--;
    const type = reader.readStringToNull();
    const name = reader.readStringToNull();
    const byteSize = reader.readInt32();
    if (format === SerializedFileFormatVersion.Unknown_2)
      reader.readInt32();
    const index = format !== SerializedFileFormatVersion.Unknown_3 ? reader.readInt32() : 0;
    const typeFlags = reader.readInt32();
    const version = reader.readInt32();
    const metaFlag = format !== SerializedFileFormatVersion.Unknown_3 ? reader.readInt32() : 0;
    nodes.push({
      type,
      name,
      byteSize,
      index,
      typeFlags,
      version,
      metaFlag,
      level: top,
      typeStrOffset: 0,
      nameStrOffset: 0,
      refTypeHash: 0n
    });
    pending.push(readCount(reader, `type tree node "${name}" child`));
  }
  return nodes;
}
function readTypeTreeBlob(reader, format) {
  if (format >= SerializedFileFormatVersion.TypeTreeWithHeader) {
    const magic = reader.readString(4);
    if (magic !== "mhtt") {
      throw new CorruptError(`magic ${JSON.stringify(magic)}, expected "mhtt"`);
    }
    const blobFormat = reader.readInt32();
    if (blobFormat !== format) {
      throw new CorruptError(`blob format ${blobFormat}, expected ${format}`);
    }
  }
  const nodeCount = readCount(reader, "type tree node");
  const stringBufferSize = readCount(reader, "type tree string buffer size");
  const nodes = [];
  for (let i = 0; i < nodeCount; i++) {
    const version = reader.readUInt16();
    const level = reader.readUInt8();
    const typeFlags = reader.readUInt8();
    const typeStrOffset = reader.readUInt32();
    const nameStrOffset = reader.readUInt32();
    const byteSize = reader.readInt32();
    const index = reader.readInt32();
    const metaFlag = reader.readInt32();
    const refTypeHash = format >= SerializedFileFormatVersion.TypeTreeNodeWithTypeFlags ? reader.readUInt64() : 0n;
    nodes.push({
      type: "",
      name: "",
      byteSize,
      index,
      typeFlags,
      version,
      metaFlag,
      level,
      typeStrOffset,
      nameStrOffset,
      refTypeHash
    });
  }
  const stringBuffer = reader.readBytes(stringBufferSize);
  for (const node of nodes) {
    node.type = readBlobString(stringBuffer, node.typeStrOffset);
    node.name = readBlobString(stringBuffer, node.nameStrOffset);
  }
  return { nodes, stringBuffer };
}
function readBlobString(buffer, value) {
  if ((value & COMMON_STRING_FLAG) !== 0)
    return commonString(value & 2147483647);
  if (value > buffer.length) {
    throw new CorruptError(`type tree string offset ${value} is past the end of the ${buffer.length}-byte buffer`);
  }
  const reader = new BinaryReader(buffer, "little");
  reader.position = value;
  return reader.readStringToNull();
}
function readInt32Array(reader) {
  const count2 = readCount(reader, "type dependency");
  if (count2 * 4 > reader.remaining) {
    throw new CorruptError(`${count2} type dependencies at offset ${reader.position} need ${count2 * 4} bytes, ${reader.remaining} remain`);
  }
  const values = [];
  for (let i = 0; i < count2; i++)
    values.push(reader.readInt32());
  return values;
}
function readCount(reader, what) {
  const offset = reader.position;
  const value = reader.readInt32();
  if (value < 0)
    throw new CorruptError(`${what} count ${value} at offset ${offset} is negative`);
  if (value > reader.remaining) {
    throw new CorruptError(`${what} count ${value} at offset ${offset} exceeds the ${reader.remaining} bytes left`);
  }
  return value;
}
function readStringField(reader, owner, field) {
  const length = readCount(reader, `${owner} ${reader.pathId} ${field} byte`);
  const text = reader.readString(length);
  reader.align();
  return text;
}
function readNamedObject(reader) {
  const base = readEditorExtension(reader);
  const owner = classIdName(reader.type) ?? `class ${reader.type}`;
  return { ...base, m_Name: readStringField(reader, owner, "m_Name") };
}
var GUID_SIZE = 16;
var DEFAULT_UNITY_VERSION = "2.5.0f5";
var STRIPPED_VERSION$1 = "0.0.0";
function readSerializedFile(data) {
  const reader = new BinaryReader(data, "big");
  const header = {
    metadataSize: reader.readUInt32(),
    fileSize: reader.readUInt32(),
    version: reader.readUInt32(),
    dataOffset: reader.readUInt32(),
    endianess: 0,
    reserved: new Uint8Array(0)
  };
  const format = header.version;
  if (format <= SerializedFileFormatVersion.Unsupported || format > SerializedFileFormatVersion.TypeTreeWithHeader) {
    throw new UnsupportedError("SerializedFile format version", format, "expected 2 to 23");
  }
  if (format >= SerializedFileFormatVersion.Unknown_9) {
    header.endianess = reader.readUInt8();
    header.reserved = reader.readBytes(3);
  } else {
    if (header.metadataSize > header.fileSize || header.fileSize > data.length) {
      throw new CorruptError(`metadata of ${header.metadataSize} bytes does not end a file of ${header.fileSize} bytes (${data.length} given)`);
    }
    reader.position = header.fileSize - header.metadataSize;
    header.endianess = reader.readUInt8();
  }
  if (format >= SerializedFileFormatVersion.LargeFilesSupport) {
    header.metadataSize = reader.readUInt32();
    header.fileSize = toOffset(reader.readInt64(), "file size");
    header.dataOffset = toOffset(reader.readInt64(), "data offset");
    reader.readInt64();
  }
  if (format >= SerializedFileFormatVersion.Unknown_9 && reader.position + header.metadataSize > data.length) {
    throw new CorruptError(`metadata of ${header.metadataSize} bytes at offset ${reader.position} runs past the end of ${data.length} bytes`);
  }
  if (header.endianess === 0)
    reader.endian = "little";
  let unityVersion = DEFAULT_UNITY_VERSION;
  let version = [0, 0, 0, 0];
  let buildType = "";
  if (format >= SerializedFileFormatVersion.Unknown_7) {
    unityVersion = reader.readStringToNull();
    ({ version, buildType } = parseUnityVersion(unityVersion));
  }
  const targetPlatform = format >= SerializedFileFormatVersion.Unknown_8 ? toBuildTarget(reader.readInt32()) : BuildTarget.UnknownPlatform;
  const enableTypeTree = format >= SerializedFileFormatVersion.HasTypeTreeHashes ? reader.readUInt8() !== 0 : true;
  const typeCount = readCount(reader, "type");
  const types = [];
  for (let i = 0; i < typeCount; i++) {
    types.push(readSerializedType(reader, format, enableTypeTree, false));
  }
  let bigIdEnabled = 0;
  if (format >= SerializedFileFormatVersion.Unknown_7 && format < SerializedFileFormatVersion.Unknown_14)
    bigIdEnabled = reader.readInt32();
  const objectCount = readCount(reader, "object");
  const objects = [];
  for (let i = 0; i < objectCount; i++) {
    objects.push(readObjectInfo(reader, format, bigIdEnabled, header.dataOffset, types));
  }
  const scriptTypes = [];
  if (format >= SerializedFileFormatVersion.HasScriptTypeIndex) {
    const scriptCount = readCount(reader, "script type");
    for (let i = 0; i < scriptCount; i++) {
      const localSerializedFileIndex = reader.readInt32();
      let localIdentifierInFile;
      if (format < SerializedFileFormatVersion.Unknown_14) {
        localIdentifierInFile = BigInt(reader.readInt32());
      } else {
        reader.align(4);
        localIdentifierInFile = reader.readInt64();
      }
      scriptTypes.push({ localSerializedFileIndex, localIdentifierInFile });
    }
  }
  const externalCount = readCount(reader, "external");
  const externals = [];
  for (let i = 0; i < externalCount; i++) {
    if (format >= SerializedFileFormatVersion.Unknown_6)
      reader.readStringToNull();
    let guid = null;
    let type = null;
    if (format >= SerializedFileFormatVersion.Unknown_5) {
      guid = reader.readBytes(GUID_SIZE);
      type = reader.readInt32();
    }
    const pathName = reader.readStringToNull();
    externals.push({ guid, type, pathName, fileName: baseName(pathName) });
  }
  const refTypes = [];
  if (format >= SerializedFileFormatVersion.SupportsRefObject) {
    const refTypeCount = readCount(reader, "ref type");
    for (let i = 0; i < refTypeCount; i++) {
      refTypes.push(readSerializedType(reader, format, enableTypeTree, true));
    }
  }
  const userInformation = format >= SerializedFileFormatVersion.Unknown_5 ? reader.readStringToNull() : "";
  return {
    header,
    unityVersion,
    version,
    buildType,
    targetPlatform,
    bigEndian: header.endianess !== 0,
    enableTypeTree,
    types,
    bigIdEnabled,
    objects,
    scriptTypes,
    externals,
    refTypes,
    userInformation
  };
}
function readObjectInfo(reader, format, bigIdEnabled, dataOffset, types) {
  let pathId;
  if (bigIdEnabled !== 0) {
    pathId = reader.readInt64();
  } else if (format < SerializedFileFormatVersion.Unknown_14) {
    pathId = BigInt(reader.readInt32());
  } else {
    reader.align(4);
    pathId = reader.readInt64();
  }
  const relativeStart = format >= SerializedFileFormatVersion.LargeFilesSupport ? toOffset(reader.readInt64(), "object byteStart") : reader.readUInt32();
  const byteStart = relativeStart + dataOffset;
  if (!Number.isSafeInteger(byteStart)) {
    throw new CorruptError(`object ${pathId} byteStart ${byteStart} is not below 2^53`);
  }
  const byteSize = reader.readUInt32();
  const typeId = reader.readInt32();
  let classId;
  let serializedType;
  if (format < SerializedFileFormatVersion.RefactoredClassId) {
    classId = reader.readUInt16();
    serializedType = types.find((t2) => t2.classId === typeId) ?? null;
  } else {
    const type = types[typeId];
    if (!type) {
      throw new CorruptError(`object ${pathId} has type index ${typeId}, but the file has ${types.length} types`);
    }
    serializedType = type;
    classId = type.classId;
  }
  let isDestroyed = 0;
  if (format < SerializedFileFormatVersion.HasScriptTypeIndex)
    isDestroyed = reader.readUInt16();
  if (format >= SerializedFileFormatVersion.HasScriptTypeIndex && format < SerializedFileFormatVersion.RefactorTypeData) {
    const scriptTypeIndex = reader.readInt16();
    if (serializedType)
      serializedType.scriptTypeIndex = scriptTypeIndex;
  }
  let stripped = 0;
  if (format === SerializedFileFormatVersion.SupportsStrippedObject || format === SerializedFileFormatVersion.RefactoredClassId) {
    stripped = reader.readUInt8();
  }
  return { pathId, byteStart, byteSize, typeId, classId, serializedType, isDestroyed, stripped };
}
function setUnityVersion(file, text) {
  if (text === STRIPPED_VERSION$1)
    return;
  file.unityVersion = text;
  ({ version: file.version, buildType: file.buildType } = parseUnityVersion(text));
}
function parseUnityVersion(text) {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:([A-Za-z]+)(\d+)?)?/.exec(text);
  const part = (i) => Number(match?.[i] ?? 0);
  return {
    version: [part(1), part(2), part(3), part(5)],
    buildType: match?.[4] ?? ""
  };
}
function baseName(path) {
  return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}
function toOffset(value, what) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CorruptError(`${what} ${value} is not a byte offset below 2^53`);
  }
  return Number(value);
}
function readVideoClip(reader) {
  const layout = videoClipLayout(reader);
  const base = readNamedObject(reader);
  if (!reader.version.every((part) => part === 0))
    return readFields$4(reader, layout, base);
  try {
    return readFields$4(reader, layout, base);
  } catch (error) {
    if (!(error instanceof CorruptError))
      throw error;
    const which = layout.videoShaders ? "2020.1" : "2019.2";
    throw refuse$5(reader, `the object does not fit ${which}'s VideoClip layout, the only one format ${reader.format} allows (${error.message})`);
  }
}
function readFields$4(reader, layout, base) {
  const out = { ...base };
  out.m_OriginalPath = readStringField(reader, "VideoClip", "m_OriginalPath");
  out.m_ProxyWidth = reader.readUInt32();
  out.m_ProxyHeight = reader.readUInt32();
  out.Width = reader.readUInt32();
  out.Height = reader.readUInt32();
  if (layout.aspectRatio) {
    out.m_PixelAspecRatioNum = reader.readUInt32();
    out.m_PixelAspecRatioDen = reader.readUInt32();
  }
  out.m_FrameRate = reader.readFloat64();
  out.m_FrameCount = reader.readUInt64();
  out.m_Format = reader.readInt32();
  out.m_AudioChannelCount = readArray$5(reader, "m_AudioChannelCount", (r2) => r2.readUInt16());
  reader.align();
  out.m_AudioSampleRate = readArray$5(reader, "m_AudioSampleRate", (r2) => r2.readUInt32());
  out.m_AudioLanguage = readArray$5(reader, "m_AudioLanguage", (r2) => readStringField(r2, "VideoClip", "m_AudioLanguage entry"));
  if (layout.videoShaders)
    out.m_VideoShaders = readArray$5(reader, "m_VideoShaders", readPPtr);
  out.m_ExternalResources = readStreamedResource(reader, "VideoClip", "m_ExternalResources");
  out.m_HasSplitAlpha = reader.readUInt8() !== 0;
  if (layout.sRGB)
    out.m_sRGB = reader.readUInt8() !== 0;
  if (reader.remaining !== 0) {
    throw new CorruptError(`VideoClip ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function videoClipLayout(reader) {
  const { version } = reader;
  if (version.every((part) => part === 0)) {
    if (reader.format >= SerializedFileFormatVersion.LargeFilesSupport) {
      return { aspectRatio: true, sRGB: true, videoShaders: true };
    }
    if (reader.format === SerializedFileFormatVersion.StoresTypeDependencies) {
      return { aspectRatio: true, sRGB: true, videoShaders: false };
    }
    throw refuse$5(reader, "below format 21 the format does not decide a VideoClip's layout");
  }
  if (!atLeast(version, 5, 6))
    throw refuse$5(reader, "no VideoClip before Unity 5.6");
  return {
    aspectRatio: atLeast(version, 2017, 2),
    sRGB: atLeast(version, 2019, 2),
    videoShaders: atLeast(version, 2020, 1)
  };
}
function readVideoClipData(reader, resources) {
  const clip = readVideoClip(reader);
  const videoData = readStreamedData(reader, resources, clip.m_ExternalResources, "VideoClip");
  return { ...clip, videoData };
}
function readStreamedResource(reader, owner, field) {
  const m_Source = readStringField(reader, owner, `${field}.m_Source`);
  const m_Offset = toNumber$1(reader, reader.readUInt64(), owner, `${field}.m_Offset`);
  const m_Size = toNumber$1(reader, reader.readUInt64(), owner, `${field}.m_Size`);
  return { m_Source, m_Offset, m_Size };
}
function readStreamedData(reader, resources, { m_Source, m_Offset, m_Size }, owner) {
  if (!m_Source) {
    throw new CorruptError(`${owner} ${reader.pathId} has no data: its resource path is empty (${m_Size} bytes at offset ${m_Offset} of no file)`);
  }
  const ref = { path: m_Source, offset: m_Offset, size: m_Size };
  if (!resources)
    throw new ResourceNotFoundError(m_Source, baseName(m_Source));
  return resources(ref, reader);
}
function toNumber$1(reader, value, owner, field) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CorruptError(`${owner} ${reader.pathId} ${field} ${value} is not a byte offset below 2^53`);
  }
  return Number(value);
}
function readArray$5(reader, what, element) {
  const count2 = readCount(reader, `VideoClip ${reader.pathId} ${what}`);
  const out = [];
  for (let i = 0; i < count2; i++)
    out.push(element(reader));
  return out;
}
function refuse$5(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
function readAudioClip(reader) {
  const { version } = reader;
  const stripped = version.every((part) => part === 0);
  if (stripped && reader.format < SerializedFileFormatVersion.RefactorShareableTypeTreeData) {
    throw refuse$4(reader, "below format 18 an AudioClip's layout depends on the Unity version");
  }
  if (!stripped && !atLeast(version, 3, 4)) {
    throw refuse$4(reader, "no known AudioClip layout before Unity 3.4");
  }
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's AudioClip holds editor-only fields`);
  }
  const base = readNamedObject(reader);
  if (!stripped) {
    const out = atLeast(version, 5, 0) ? readFields$3(reader, base, atLeast(version, 2017, 1)) : readLegacyFields(reader, base);
    checkEnd$1(reader);
    return out;
  }
  try {
    const out = readFields$3(reader, base, true);
    checkEnd$1(reader);
    return out;
  } catch (error) {
    if (!(error instanceof CorruptError))
      throw error;
    throw refuse$4(reader, `the object does not fit 2017.1's AudioClip layout, the only one formats 18 and later allow (${error.message})`);
  }
}
function checkEnd$1(reader) {
  if (reader.remaining !== 0) {
    throw new CorruptError(`AudioClip ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
}
function readFields$3(reader, base, ambisonic) {
  const out = { ...base };
  out.m_LoadType = reader.readInt32();
  out.m_Channels = reader.readInt32();
  out.m_Frequency = reader.readInt32();
  out.m_BitsPerSample = reader.readInt32();
  out.m_Length = reader.readFloat32();
  out.m_IsTrackerFormat = readBool$5(reader);
  if (ambisonic)
    out.m_Ambisonic = readBool$5(reader);
  reader.align();
  out.m_SubsoundIndex = reader.readInt32();
  out.m_PreloadAudioData = readBool$5(reader);
  out.m_LoadInBackground = readBool$5(reader);
  out.m_Legacy3D = readBool$5(reader);
  reader.align();
  out.m_Resource = readStreamedResource(reader, "AudioClip", "m_Resource");
  out.m_CompressionFormat = reader.readInt32();
  return out;
}
function readLegacyFields(reader, base) {
  const out = { ...base };
  out.m_Format = reader.readInt32();
  out.m_Type = reader.readInt32();
  out.m_3D = readBool$5(reader);
  out.m_UseHardware = readBool$5(reader);
  reader.align();
  out.m_Stream = reader.readInt32();
  const at = reader.position;
  const count2 = reader.readInt32();
  const padded = count2 + (4 - count2 % 4) % 4;
  if (count2 >= 0 && reader.remaining !== padded && reader.remaining === 4) {
    out.m_Size = count2;
    out.m_Offset = reader.readUInt32();
    return out;
  }
  if (count2 < 0 || count2 > reader.remaining) {
    throw new CorruptError(`AudioClip ${reader.pathId} m_AudioData byte count ${count2} at offset ${at} does not fit the ${reader.remaining} bytes left`);
  }
  out.m_AudioData = reader.readBytes(count2);
  reader.align();
  return out;
}
function readAudioClipData(reader, resources) {
  const clip = readAudioClip(reader);
  if (clip.m_AudioData) {
    if (clip.m_AudioData.length === 0) {
      throw new CorruptError(`AudioClip ${reader.pathId} has no data: m_AudioData is empty`);
    }
    return { ...clip, audioData: clip.m_AudioData };
  }
  if (clip.m_Offset !== void 0) {
    const source = `${reader.fileName}.resS`;
    const resource2 = { m_Source: source, m_Offset: clip.m_Offset, m_Size: clip.m_Size };
    return { ...clip, audioData: readStreamedData(reader, resources, resource2, "AudioClip") };
  }
  const resource = clip.m_Resource;
  return { ...clip, audioData: readStreamedData(reader, resources, resource, "AudioClip") };
}
function readBool$5(reader) {
  return reader.readUInt8() !== 0;
}
function refuse$4(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
var SpritePackingRotation = {
  None: 0,
  FlipHorizontal: 1,
  FlipVertical: 2,
  Rotate180: 3,
  Rotate90: 4
};
function readSprite(reader) {
  const version = layoutVersion$2(reader, "Sprite", 4, 3);
  const out = readNamedObject(reader);
  assumingLayout(reader, "Sprite", () => readSpriteFields(reader, version, out));
  return out;
}
function readSpriteFields(reader, version, out) {
  out.m_Rect = readRectf$1(reader);
  out.m_Offset = readVector2$3(reader);
  if (atLeast(version, 4, 5))
    out.m_Border = readVector4(reader);
  out.m_PixelsToUnits = reader.readFloat32();
  if (atLeast(version, 5, 4, 2) || isPatchFrom(reader, 5, 4, 1, 3)) {
    out.m_Pivot = readVector2$3(reader);
  }
  out.m_Extrude = reader.readUInt32();
  if (atLeast(version, 5, 3) && !atLeast(version, 6e3, 5)) {
    out.m_IsPolygon = readBool$4(reader);
  }
  reader.align();
  if (atLeast(version, 2017, 1)) {
    out.m_RenderDataKey = [readGUID(reader), reader.readInt64()];
    out.m_AtlasTags = readArray$4(reader, "Sprite", "m_AtlasTags", (r2) => readStringField(r2, "Sprite", "m_AtlasTags tag"));
    out.m_SpriteAtlas = readPPtr(reader);
  }
  out.m_RD = readSpriteRenderData(reader, version);
  reader.align();
  if (atLeast(version, 2017, 1)) {
    out.m_PhysicsShape = readArray$4(reader, "Sprite", "m_PhysicsShape", (r2) => readArray$4(r2, "Sprite", "m_PhysicsShape outline", readVector2$3));
  }
  if (atLeast(version, 2018, 1)) {
    out.m_Bones = readArray$4(reader, "Sprite", "m_Bones", (r2) => readBone(r2, version, "Sprite", "m_Bones"));
  }
  if (atLeast(version, 2023, 1)) {
    out.m_ScriptableObjects = readArray$4(reader, "Sprite", "m_ScriptableObjects", readPPtr);
  }
  endOfObject(reader, "Sprite");
}
function readSpriteRenderData(reader, version) {
  const out = { texture: readPPtr(reader) };
  if (atLeast(version, 5, 2))
    out.alphaTexture = readPPtr(reader);
  if (atLeast(version, 2019, 1))
    out.secondaryTextures = readSecondaryTextures(reader, "Sprite");
  if (atLeast(version, 5, 6)) {
    out.m_SubMeshes = readArray$4(reader, "Sprite", "m_SubMeshes", (r2) => readSubMesh(r2, version));
    const indexBytes = readCount(reader, `Sprite ${reader.pathId} m_IndexBuffer byte`);
    out.m_IndexBuffer = reader.readBytes(indexBytes);
    reader.align();
    out.m_VertexData = readVertexData(reader, version, "Sprite");
  } else {
    out.vertices = readArray$4(reader, "Sprite", "vertices", (r2) => readSpriteVertex(r2, version));
    out.indices = readArray$4(reader, "Sprite", "indices", (r2) => r2.readUInt16());
    reader.align();
  }
  if (atLeast(version, 2018, 1)) {
    out.m_Bindpose = readArray$4(reader, "Sprite", "m_Bindpose", readMatrix$1);
    if (!atLeast(version, 2018, 2)) {
      out.m_SourceSkin = readArray$4(reader, "Sprite", "m_SourceSkin", readBoneWeights);
    }
  }
  if (atLeast(version, 6e3, 5))
    out.m_BlendShapes = readBlendShapeData(reader, version, "Sprite");
  out.textureRect = readRectf$1(reader);
  out.textureRectOffset = readVector2$3(reader);
  const [major, minor, patch] = version;
  if (atLeast(version, 5, 6) || major === 5 && minor === 5 && patch >= 3 || major === 5 && minor === 4 && patch >= 6) {
    out.atlasRectOffset = readVector2$3(reader);
  }
  out.settingsRaw = reader.readUInt32();
  if (atLeast(version, 4, 5))
    out.uvTransform = readVector4(reader);
  if (atLeast(version, 2017, 1))
    out.downscaleMultiplier = reader.readFloat32();
  return out;
}
function readSpriteVertex(reader, version) {
  const pos = reader.readVector3();
  return atLeast(version, 4, 5) ? { pos } : { pos, uv: readVector2$3(reader) };
}
function readSubMesh(reader, version) {
  const out = {
    firstByte: reader.readUInt32(),
    indexCount: reader.readUInt32(),
    topology: reader.readInt32()
  };
  if (atLeast(version, 2017, 3))
    out.baseVertex = reader.readUInt32();
  out.firstVertex = reader.readUInt32();
  out.vertexCount = reader.readUInt32();
  out.localAABB = { m_Center: vector3(reader, version), m_Extent: vector3(reader, version) };
  return out;
}
function readVertexData(reader, version, owner) {
  const out = {};
  if (!atLeast(version, 2018, 1))
    out.m_CurrentChannels = reader.readInt32();
  out.m_VertexCount = reader.readUInt32();
  out.m_Channels = readArray$4(reader, owner, "m_Channels", (r2) => ({
    stream: r2.readUInt8(),
    offset: r2.readUInt8(),
    format: r2.readUInt8(),
    dimension: r2.readUInt8()
  }));
  out.m_DataSize = reader.readBytes(readCount(reader, `${owner} ${reader.pathId} m_DataSize byte`));
  reader.align();
  return out;
}
function readMatrix$1(reader) {
  const out = {};
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      out[`e${row}${column}`] = reader.readFloat32();
    }
  }
  return out;
}
function readBoneWeights(reader) {
  return {
    "weight[0]": reader.readFloat32(),
    "weight[1]": reader.readFloat32(),
    "weight[2]": reader.readFloat32(),
    "weight[3]": reader.readFloat32(),
    "boneIndex[0]": reader.readInt32(),
    "boneIndex[1]": reader.readInt32(),
    "boneIndex[2]": reader.readInt32(),
    "boneIndex[3]": reader.readInt32()
  };
}
function readBlendShapeData(reader, version, owner, field = "m_BlendShapes") {
  const out = {
    vertices: readArray$4(reader, owner, `${field} vertices`, (r2) => ({
      vertex: vector3(r2, version),
      normal: vector3(r2, version),
      tangent: vector3(r2, version),
      index: r2.readUInt32()
    })),
    shapes: readArray$4(reader, owner, `${field} shapes`, (r2) => {
      const shape = {
        firstVertex: r2.readUInt32(),
        vertexCount: r2.readUInt32(),
        hasNormals: readBool$4(r2),
        hasTangents: readBool$4(r2)
      };
      r2.align();
      return shape;
    }),
    channels: readArray$4(reader, owner, `${field} channels`, (r2) => ({
      name: readStringField(r2, owner, `${field} channel name`),
      nameHash: r2.readUInt32(),
      frameIndex: r2.readInt32(),
      frameCount: r2.readInt32()
    })),
    fullWeights: readArray$4(reader, owner, `${field} fullWeights`, (r2) => r2.readFloat32())
  };
  reader.align();
  return out;
}
function readBone(reader, version, owner, field) {
  const v2021 = atLeast(version, 2021, 1);
  const out = { name: readStringField(reader, owner, `${field} name`) };
  if (v2021)
    out.guid = readStringField(reader, owner, `${field} guid`);
  out.position = vector3(reader, version);
  out.rotation = {
    x: reader.readFloat32(),
    y: reader.readFloat32(),
    z: reader.readFloat32(),
    w: reader.readFloat32()
  };
  out.length = reader.readFloat32();
  out.parentId = reader.readInt32();
  if (v2021)
    out.color = { rgba: reader.readUInt32() };
  return out;
}
function readSecondaryTextures(reader, owner) {
  return readArray$4(reader, owner, "secondaryTextures", (r2) => ({
    texture: readPPtr(r2),
    // Upstream reads a C string here; Unity writes an aligned string.
    name: readStringField(r2, owner, "secondaryTextures name")
  }));
}
function readRectf$1(reader) {
  return {
    x: reader.readFloat32(),
    y: reader.readFloat32(),
    width: reader.readFloat32(),
    height: reader.readFloat32()
  };
}
function readVector2$3(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32() };
}
function readVector4(reader) {
  return {
    x: reader.readFloat32(),
    y: reader.readFloat32(),
    z: reader.readFloat32(),
    w: reader.readFloat32()
  };
}
function readGUID(reader) {
  const out = {};
  for (let i = 0; i < 4; i++)
    out[`data[${i}]`] = reader.readUInt32();
  return out;
}
function readArray$4(reader, owner, what, element) {
  const count2 = readCount(reader, `${owner} ${reader.pathId} ${what}`);
  const out = [];
  for (let i = 0; i < count2; i++)
    out.push(element(reader));
  return out;
}
function isPatchFrom(reader, major, minor, patch, build) {
  const [a, b, c, d] = reader.version;
  return a === major && b === minor && c === patch && reader.buildType === "p" && d >= build;
}
var UNITY_2019$1 = [2019, 4, 0, 0];
function layoutVersion$2(reader, owner, major, minor) {
  let { version } = reader;
  const { format } = reader;
  if (version.every((part) => part === 0)) {
    if (format < SerializedFileFormatVersion.RefactorShareableTypeTreeData || format > SerializedFileFormatVersion.StoresTypeDependencies) {
      throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: a ${owner}'s layout depends on the Unity version, which this format ${format} file does not record, and its bytes cannot decide it`);
    }
    version = UNITY_2019$1;
  } else if (!atLeast(version, major, minor)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: Unity has no ${owner} before ${major}.${minor}`);
  }
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's ${owner} holds editor-only fields`);
  }
  return version;
}
function assumingLayout(reader, owner, read) {
  if (!reader.version.every((part) => part === 0)) {
    read();
    return;
  }
  try {
    read();
  } catch (error) {
    if (!(error instanceof CorruptError))
      throw error;
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: the object does not fit 2019's ${owner} layout, the only one formats 18 to 21 allow (${error.message})`);
  }
}
function vector3(reader, version) {
  if (version === reader.version)
    return reader.readVector3();
  return { x: reader.readFloat32(), y: reader.readFloat32(), z: reader.readFloat32() };
}
function endOfObject(reader, owner) {
  if (reader.remaining !== 0) {
    throw new CorruptError(`${owner} ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
}
function readBool$4(reader) {
  return reader.readUInt8() !== 0;
}
function readTexture$1(reader) {
  const { version } = reader;
  if (version.every((part) => part === 0)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: a texture's fields depend on the Unity version, and this file does not record one`);
  }
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's texture holds editor-only fields`);
  }
  const base = readNamedObject(reader);
  if (!atLeast(version, 2017, 3))
    return base;
  const out = { ...base };
  if (!atLeast(version, 2023, 2)) {
    out.m_ForcedFallbackFormat = reader.readInt32();
    out.m_DownscaleFallback = reader.readUInt8() !== 0;
  }
  if (atLeast(version, 2020, 2))
    out.m_IsAlphaChannelOptional = reader.readUInt8() !== 0;
  reader.align();
  return out;
}
function readTexture2D(reader) {
  const out = readTexture2DFields(reader, "Texture2D");
  if (reader.remaining !== 0) {
    throw new CorruptError(`Texture2D ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function readTexture2DFields(reader, owner) {
  const base = readTexture$1(reader);
  const { version } = reader;
  const v2020_1 = atLeast(version, 2020, 1);
  const out = { ...base };
  out.m_Width = reader.readInt32();
  out.m_Height = reader.readInt32();
  out.m_CompleteImageSize = v2020_1 ? reader.readUInt32() : reader.readInt32();
  if (v2020_1)
    out.m_MipsStripped = reader.readInt32();
  out.m_TextureFormat = reader.readInt32();
  if (atLeast(version, 5, 2))
    out.m_MipCount = reader.readInt32();
  else
    out.m_MipMap = readBool$3(reader);
  if (atLeast(version, 2, 6))
    out.m_IsReadable = readBool$3(reader);
  if (v2020_1) {
    out.m_IsPreProcessed = readBool$3(reader);
    readMipmapLimit(reader, out, owner);
  } else if (atLeast(version, 2019, 4, 9)) {
    readMipmapLimit(reader, out, owner);
    out.m_IsPreProcessed = readBool$3(reader);
  } else {
    readMipmapLimit(reader, out, owner);
  }
  if (atLeast(version, 3, 0) && !atLeast(version, 5, 5))
    out.m_ReadAllowed = readBool$3(reader);
  if (atLeast(version, 2018, 2))
    out.m_StreamingMipmaps = readBool$3(reader);
  reader.align();
  if (atLeast(version, 2018, 2))
    out.m_StreamingMipmapsPriority = reader.readInt32();
  out.m_ImageCount = reader.readInt32();
  out.m_TextureDimension = reader.readInt32();
  out.m_TextureSettings = readTextureSettings(reader);
  if (atLeast(version, 3, 0))
    out.m_LightmapFormat = reader.readInt32();
  if (atLeast(version, 3, 5))
    out.m_ColorSpace = reader.readInt32();
  if (atLeast(version, 2020, 2)) {
    out.m_PlatformBlob = reader.readBytes(readCount(reader, "m_PlatformBlob byte"));
    reader.align();
  }
  out["image data"] = reader.readBytes(readCount(reader, "image data byte"));
  reader.align();
  if (atLeast(version, 5, 3))
    out.m_StreamData = readStreamingInfo(reader, owner);
  return out;
}
function readMipmapLimit(reader, out, owner) {
  if (atLeast(reader.version, 2022, 2)) {
    out.m_IgnoreMipmapLimit = readBool$3(reader);
    reader.align();
    out.m_MipmapLimitGroupName = readStringField(reader, owner, "m_MipmapLimitGroupName");
  } else if (atLeast(reader.version, 2019, 3)) {
    out.m_IgnoreMasterTextureLimit = readBool$3(reader);
  }
}
function readTextureSettings(reader) {
  const m_FilterMode = reader.readInt32();
  const m_Aniso = reader.readInt32();
  const m_MipBias = reader.readFloat32();
  if (atLeast(reader.version, 2017, 1)) {
    return {
      m_FilterMode,
      m_Aniso,
      m_MipBias,
      m_WrapU: reader.readInt32(),
      m_WrapV: reader.readInt32(),
      m_WrapW: reader.readInt32()
    };
  }
  return { m_FilterMode, m_Aniso, m_MipBias, m_WrapMode: reader.readInt32() };
}
function readStreamingInfo(reader, owner = "Texture2D", version = reader.version) {
  let offset;
  if (atLeast(version, 2020, 1)) {
    const value = reader.readUInt64();
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new CorruptError(`${owner} ${reader.pathId} m_StreamData offset ${value} is not a byte offset below 2^53`);
    }
    offset = Number(value);
  } else {
    offset = reader.readUInt32();
  }
  const size = reader.readUInt32();
  return { offset, size, path: readStringField(reader, owner, "m_StreamData path") };
}
function readBool$3(reader) {
  return reader.readUInt8() !== 0;
}
function readCubemap(reader) {
  refuseBefore2019(reader, "Cubemap");
  const out = readTexture2DFields(reader, "Cubemap");
  out.m_SourceTextures = readArray$4(reader, "Cubemap", "m_SourceTextures", readPPtr);
  if (reader.remaining !== 0) {
    throw new CorruptError(`Cubemap ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function refuseBefore2019(reader, owner) {
  const stripped = reader.version.every((part) => part === 0);
  if (!stripped && !atLeast(reader.version, 2019, 1)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: the ${owner} reader reads Unity 2019.1 and later, the supported floor; readTypeTree() reads an older one`);
  }
}
var GfxPrimitiveType = {
  Triangles: 0,
  TriangleStrip: 1,
  Quads: 2,
  Lines: 3,
  LineStrip: 4,
  Points: 5
};
function readMesh(reader) {
  const stripped = reader.version.every((part) => part === 0);
  if (!stripped && !atLeast(reader.version, 2019, 1)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: the Mesh reader reads Unity 2019.1 and later, the supported floor; readTypeTree() reads an older one`);
  }
  const version = layoutVersion$2(reader, "Mesh", 2019, 1);
  const out = readNamedObject(reader);
  assumingLayout(reader, "Mesh", () => readMeshFields(reader, version, out));
  return out;
}
function readMeshFields(reader, version, out) {
  out.m_SubMeshes = readArray$4(reader, "Mesh", "m_SubMeshes", (r2) => readSubMesh(r2, version));
  out.m_Shapes = readBlendShapeData(reader, version, "Mesh", "m_Shapes");
  out.m_BindPose = readArray$4(reader, "Mesh", "m_BindPose", readMatrix$1);
  out.m_BoneNameHashes = readArray$4(reader, "Mesh", "m_BoneNameHashes", (r2) => r2.readUInt32());
  out.m_RootBoneNameHash = reader.readUInt32();
  out.m_BonesAABB = readArray$4(reader, "Mesh", "m_BonesAABB", (r2) => ({
    m_Min: readVector3f(r2),
    m_Max: readVector3f(r2)
  }));
  out.m_VariableBoneCountWeights = {
    m_Data: readArray$4(reader, "Mesh", "m_VariableBoneCountWeights", (r2) => r2.readUInt32())
  };
  out.m_MeshCompression = reader.readUInt8();
  out.m_IsReadable = readBool$2(reader);
  out.m_KeepVertices = readBool$2(reader);
  out.m_KeepIndices = readBool$2(reader);
  reader.align();
  out.m_IndexFormat = reader.readInt32();
  out.m_IndexBuffer = readByteArray$1(reader, "m_IndexBuffer");
  out.m_VertexData = readVertexData(reader, version, "Mesh");
  out.m_CompressedMesh = readCompressedMesh(reader);
  out.m_LocalAABB = { m_Center: readVector3f(reader), m_Extent: readVector3f(reader) };
  if (!atLeast(version, 6e3, 6))
    out.m_MeshUsageFlags = reader.readInt32();
  if (atLeast(version, 2022, 1))
    out.m_CookingOptions = reader.readInt32();
  if (atLeast(version, 6e3, 6)) {
    out.m_PreBakeConvexCollisionMesh = readBool$2(reader);
    out.m_PreBakeTriangleCollisionMesh = readBool$2(reader);
    reader.align();
  }
  out.m_BakedConvexCollisionMesh = readByteArray$1(reader, "m_BakedConvexCollisionMesh");
  out.m_BakedTriangleCollisionMesh = readByteArray$1(reader, "m_BakedTriangleCollisionMesh");
  out["m_MeshMetrics[0]"] = reader.readFloat32();
  out["m_MeshMetrics[1]"] = reader.readFloat32();
  reader.align();
  out.m_StreamData = readStreamingInfo(reader, "Mesh", version);
  if (atLeast(version, 6e3, 2))
    out.m_MeshLodInfo = readMeshLodInfo(reader);
  endOfObject(reader, "Mesh");
}
function readCompressedMesh(reader) {
  return {
    m_Vertices: readPackedFloats(reader, "m_Vertices"),
    m_UV: readPackedFloats(reader, "m_UV"),
    m_Normals: readPackedFloats(reader, "m_Normals"),
    m_Tangents: readPackedFloats(reader, "m_Tangents"),
    m_Weights: readPackedInts(reader, "m_Weights"),
    m_NormalSigns: readPackedInts(reader, "m_NormalSigns"),
    m_TangentSigns: readPackedInts(reader, "m_TangentSigns"),
    m_FloatColors: readPackedFloats(reader, "m_FloatColors"),
    m_BoneIndices: readPackedInts(reader, "m_BoneIndices"),
    m_Triangles: readPackedInts(reader, "m_Triangles"),
    m_UVInfo: reader.readUInt32()
  };
}
function readPackedFloats(reader, field) {
  const m_NumItems = reader.readUInt32();
  const m_Range = reader.readFloat32();
  const m_Start = reader.readFloat32();
  const m_Data = readByteArray$1(reader, `m_CompressedMesh.${field}.m_Data`);
  const m_BitSize = reader.readUInt8();
  reader.align();
  return { m_NumItems, m_Range, m_Start, m_Data, m_BitSize };
}
function readPackedInts(reader, field) {
  const m_NumItems = reader.readUInt32();
  const m_Data = readByteArray$1(reader, `m_CompressedMesh.${field}.m_Data`);
  const m_BitSize = reader.readUInt8();
  reader.align();
  return { m_NumItems, m_Data, m_BitSize };
}
function readMeshLodInfo(reader) {
  return {
    m_LodSelectionCurve: { m_LodSlope: reader.readFloat32(), m_LodBias: reader.readFloat32() },
    m_NumLevels: reader.readInt32(),
    m_SubMeshes: readArray$4(reader, "Mesh", "m_MeshLodInfo.m_SubMeshes", (r2) => ({
      m_Levels: readArray$4(r2, "Mesh", "m_MeshLodInfo.m_SubMeshes.m_Levels", (l) => ({
        m_IndexStart: l.readUInt32(),
        m_IndexCount: l.readUInt32()
      }))
    }))
  };
}
function readByteArray$1(reader, field) {
  const bytes = reader.readBytes(readCount(reader, `Mesh ${reader.pathId} ${field} byte`));
  reader.align();
  return bytes;
}
function readVector3f(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32(), z: reader.readFloat32() };
}
function readBool$2(reader) {
  return reader.readUInt8() !== 0;
}
function readMeshData(reader, resources) {
  const mesh = readMesh(reader);
  let vertexBytes = mesh.m_VertexData.m_DataSize;
  const stream = mesh.m_StreamData;
  if (stream.path && mesh.m_VertexData.m_VertexCount > 0) {
    if (!resources)
      throw new ResourceNotFoundError(stream.path, baseName(stream.path));
    vertexBytes = resources(stream, reader);
  }
  const decoded = new Decoder2(mesh, reader);
  decoded.readVertexStreams(vertexBytes);
  decoded.decompress();
  const indices = decoded.triangles();
  const { vertexCount, vertices, normals, tangents, colors, uv, skin } = decoded;
  return {
    ...mesh,
    vertexCount,
    ...vertices && { vertices },
    ...normals && { normals },
    ...tangents && { tangents },
    ...colors && { colors },
    uv,
    ...skin && { skin },
    indices
  };
}
var FORMAT_SIZE = [
  4,
  // Float
  2,
  // Float16
  1,
  // UNorm8
  1,
  // SNorm8
  2,
  // UNorm16
  2,
  // SNorm16
  1,
  // UInt8
  1,
  // SInt8
  2,
  // UInt16
  2,
  // SInt16
  4,
  // UInt32
  4
  // SInt32
];
var FIRST_INT_FORMAT = 6;
var EPSILON = Math.fround(1e-5);
var f = Math.fround;
var Decoder2 = class {
  constructor(mesh, reader) {
    this.mesh = mesh;
    this.reader = reader;
    this.uv = new Array(8).fill(void 0);
    this.vertexCount = mesh.m_VertexData.m_VertexCount;
    this.indexBuffer = this.readIndexBuffer();
  }
  /** `Mesh <pathId>`, for error messages. */
  get owner() {
    return `Mesh ${this.reader.pathId}`;
  }
  /** Upstream's `m_IndexBuffer`: `UInt16` or `UInt32` values in the file's byte order. */
  readIndexBuffer() {
    const bytes = this.mesh.m_IndexBuffer;
    const view2 = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = this.reader.endian === "little";
    const size = this.mesh.m_IndexFormat === 0 ? 2 : 4;
    const out = new Uint32Array(Math.floor(bytes.length / size));
    for (let i = 0; i < out.length; i++) {
      out[i] = size === 2 ? view2.getUint16(i * 2, little) : view2.getUint32(i * 4, little);
    }
    return out;
  }
  /** Upstream `VertexData.GetStreams`: each stream's channels, start and stride. */
  streams() {
    const { m_VertexCount: count2, m_Channels: channels } = this.mesh.m_VertexData;
    const streamCount = Math.max(-1, ...channels.map((c) => c.stream)) + 1;
    const out = [];
    let offset = 0;
    for (let s = 0; s < streamCount; s++) {
      let channelMask = 0;
      let stride = 0;
      channels.forEach((channel, chn) => {
        const dimension = channel.dimension & 15;
        if (channel.stream !== s || dimension === 0)
          return;
        channelMask |= 1 << chn;
        stride += dimension * this.formatSize(channel.format, chn);
      });
      out.push({ channelMask, offset, stride });
      offset = offset + Math.imul(count2, stride) >>> 0;
      offset = (offset + 15 & -16) >>> 0;
    }
    return out;
  }
  /** Bytes per component of a vertex format (upstream `MeshHelper.GetFormatSize`). */
  formatSize(format, chn) {
    const size = FORMAT_SIZE[format];
    if (size === void 0) {
      throw new UnsupportedError("vertex format", format, `${this.owner} channel ${chn}`);
    }
    return size;
  }
  /** Upstream `ReadVertexData`, for the 2018+ channel numbering. */
  readVertexStreams(bytes) {
    const streams = this.streams();
    const view2 = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = this.reader.endian === "little";
    const count2 = this.vertexCount;
    this.mesh.m_VertexData.m_Channels.forEach((channel, chn) => {
      const dimension = channel.dimension & 15;
      if (dimension === 0)
        return;
      const stream = streams[channel.stream];
      if ((stream.channelMask >>> chn & 1) === 0)
        return;
      const format = channel.format;
      const size = this.formatSize(format, chn);
      const start = stream.offset + channel.offset;
      const at = (v, d) => start + stream.stride * v + size * d;
      if (count2 > 0 && at(count2 - 1, dimension - 1) + size > bytes.length) {
        throw new CorruptError(`${this.owner} channel ${chn}: ${count2} vertices of stride ${stream.stride} from byte ${start} run past the ${bytes.length} bytes of vertex data`);
      }
      const isInt = format >= FIRST_INT_FORMAT;
      const length = count2 * dimension;
      const values = isInt ? new Int32Array(length) : new Float32Array(length);
      for (let v = 0; v < count2; v++) {
        for (let d = 0; d < dimension; d++) {
          values[v * dimension + d] = component(view2, at(v, d), format, little);
        }
      }
      this.assign(chn, dimension, format, isInt ? void 0 : values, values);
    });
  }
  /**
   * Upstream's switch on the channel (2018+ numbering): an attribute takes
   * the float components, so an integer format leaves it `undefined`.
   */
  assign(chn, dimension, format, floats, values) {
    if (chn === 0)
      this.vertices = floats;
    else if (chn === 1)
      this.normals = floats;
    else if (chn === 2)
      this.tangents = floats;
    else if (chn === 3)
      this.colors = floats;
    else if (chn >= 4 && chn <= 11)
      this.uv[chn - 4] = floats;
    else if (chn === 12 || chn === 13) {
      const weights = chn === 12;
      if (weights !== (floats !== void 0)) {
        throw new UnsupportedError("vertex format", format, `${this.owner}: bone ${weights ? "weights" : "indices"} in ${weights ? "an integer" : "a float"} format`);
      }
      if (dimension > 4) {
        throw new UnsupportedError("bones per vertex", dimension, `${this.owner}: a vertex holds at most four bone ${weights ? "weights" : "indices"}`);
      }
      const skin = this.skin ?? (this.skin = newSkin(this.vertexCount));
      for (let i = 0; i < this.vertexCount; i++) {
        for (let j = 0; j < dimension; j++) {
          const value = values[i * dimension + j];
          if (weights)
            skin[i].weight[j] = value;
          else
            skin[i].boneIndex[j] = value;
        }
      }
    }
  }
  /**
   * Upstream `DecompressCompressedMesh`, from 5.0: each non-empty vector
   * replaces its attribute.
   */
  decompress() {
    const packed = this.mesh.m_CompressedMesh;
    if (packed.m_Vertices.m_NumItems > 0) {
      this.vertexCount = Math.trunc(packed.m_Vertices.m_NumItems / 3);
      this.vertices = this.unpackFloats(packed.m_Vertices, "m_Vertices", 3);
    }
    if (packed.m_UV.m_NumItems > 0)
      this.decompressUV(packed);
    if (packed.m_Normals.m_NumItems > 0) {
      const signs = this.unpackInts(packed.m_NormalSigns, "m_NormalSigns");
      this.normals = this.decompressDirections(packed.m_Normals, "m_Normals", signs, 1, 3);
    }
    if (packed.m_Tangents.m_NumItems > 0) {
      const signs = this.unpackInts(packed.m_TangentSigns, "m_TangentSigns");
      this.tangents = this.decompressDirections(packed.m_Tangents, "m_Tangents", signs, 2, 4);
    }
    if (packed.m_FloatColors.m_NumItems > 0) {
      this.colors = this.unpackFloats(packed.m_FloatColors, "m_FloatColors", 1);
    }
    if (packed.m_Weights.m_NumItems > 0)
      this.decompressSkin(packed);
    if (packed.m_Triangles.m_NumItems > 0) {
      this.indexBuffer = Uint32Array.from(this.unpackInts(packed.m_Triangles, "m_Triangles"));
    }
  }
  /** The UV channels of a compressed mesh, by `m_UVInfo`, or UV0 and UV1 without it. */
  decompressUV(packed) {
    const count2 = this.vertexCount;
    const info = packed.m_UVInfo;
    if (info === 0) {
      this.uv[0] = this.unpackFloats(packed.m_UV, "m_UV", 2, 0, count2);
      if (packed.m_UV.m_NumItems >= count2 * 4) {
        this.uv[1] = this.unpackFloats(packed.m_UV, "m_UV", 2, count2 * 2, count2);
      }
      return;
    }
    let start = 0;
    for (let uv = 0; uv < 8; uv++) {
      const bits = info >>> uv * 4 & 15;
      if ((bits & 4) === 0)
        continue;
      const dimension = 1 + (bits & 3);
      this.uv[uv] = this.unpackFloats(packed.m_UV, "m_UV", dimension, start, count2);
      start += dimension * count2;
    }
  }
  /**
   * Normals (`width` 3) or tangents (4) from their packed x and y: z from the
   * unit length, negated where its sign is 0, and a tangent's w from the
   * second sign. Every step in float32, as upstream's `float` arithmetic.
   */
  decompressDirections(vector, field, signs, signsPerItem, width) {
    const xy = this.unpackFloats(vector, field, 2);
    const count2 = Math.trunc(vector.m_NumItems / 2);
    if (signs.length < count2 * signsPerItem) {
      throw new CorruptError(`${this.owner} m_CompressedMesh.${field}: ${count2} items need ${count2 * signsPerItem} signs, and there are ${signs.length}`);
    }
    const out = new Float32Array(count2 * width);
    for (let i = 0; i < count2; i++) {
      let x = xy[i * 2];
      let y = xy[i * 2 + 1];
      const zsqr = f(f(1 - f(x * x)) - f(y * y));
      let z;
      if (zsqr >= 0) {
        z = f(Math.sqrt(zsqr));
      } else {
        z = 0;
        const length = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
        if (length > EPSILON) {
          const inverse = f(1 / length);
          x = f(x * inverse);
          y = f(y * inverse);
          z = f(z * inverse);
        } else {
          x = y = z = 0;
        }
      }
      if (signs[i * signsPerItem] === 0)
        z = -z;
      out[i * width] = x;
      out[i * width + 1] = y;
      out[i * width + 2] = z;
      if (width === 4)
        out[i * width + 3] = signs[i * 2 + 1] > 0 ? 1 : -1;
    }
    return out;
  }
  /**
   * Bone weights in 31ths, up to four per vertex: a vertex ends when its
   * weights reach 31, or after three, whose remainder makes a fourth with
   * one more bone index.
   */
  decompressSkin(packed) {
    const weights = this.unpackInts(packed.m_Weights, "m_Weights");
    const bones = this.unpackInts(packed.m_BoneIndices, "m_BoneIndices");
    const skin = this.skin = newSkin(this.vertexCount);
    let vertex = 0;
    let bone = 0;
    let j = 0;
    let sum = 0;
    const next = () => {
      if (bone >= bones.length) {
        throw new CorruptError(`${this.owner} m_CompressedMesh: the bone weights need more than the ${bones.length} bone indices of m_BoneIndices`);
      }
      return bones[bone++];
    };
    for (const weight of weights) {
      const at = skin[vertex];
      if (!at) {
        throw new CorruptError(`${this.owner} m_CompressedMesh: m_Weights runs past the ${skin.length} vertices`);
      }
      at.weight[j] = f(weight / 31);
      at.boneIndex[j] = next();
      j++;
      sum += weight;
      if (sum >= 31) {
        for (; j < 4; j++) {
          at.weight[j] = 0;
          at.boneIndex[j] = 0;
        }
      } else if (j === 3) {
        at.weight[3] = f((31 - sum) / 31);
        at.boneIndex[3] = next();
      } else {
        continue;
      }
      vertex++;
      j = 0;
      sum = 0;
    }
  }
  /**
   * Upstream `PackedFloatVector.UnpackFloats`, for the strides it is called
   * with (`itemCount` floats a chunk): `chunks` chunks from item `start`,
   * every chunk of the vector by default. In float32, as upstream's `float`
   * arithmetic: `x / (scale * (2^bits - 1)) + m_Start`, `scale` being
   * `1 / m_Range`.
   */
  unpackFloats(vector, field, itemCount, start = 0, chunks = Math.trunc(vector.m_NumItems / itemCount)) {
    const bits = vector.m_BitSize;
    const total = itemCount * chunks;
    this.checkBits(vector, field, start, total);
    const scale = f(1 / vector.m_Range);
    const denominator = f(scale * f((1 << bits) - 1 | 0));
    const mask = (1 << bits >>> 0) - 1;
    const out = new Float32Array(total);
    const read = bitReader(vector.m_Data, bits * start);
    for (let i = 0; i < total; i++) {
      const x = (read(bits) & mask) >>> 0;
      out[i] = f(f(f(x) / denominator) + vector.m_Start);
    }
    return out;
  }
  /** Upstream `PackedIntVector.UnpackInts`: every item, as Int32 values. */
  unpackInts(vector, field) {
    const bits = vector.m_BitSize;
    this.checkBits(vector, field, 0, vector.m_NumItems);
    const mask = (1 << bits) - 1 | 0;
    const out = new Int32Array(vector.m_NumItems);
    const read = bitReader(vector.m_Data, 0);
    for (let i = 0; i < out.length; i++)
      out[i] = read(bits) & mask;
    return out;
  }
  /**
   * Items `start` to `start + count` must lie inside `m_Data` (upstream throws
   * on the first that does not).
   */
  checkBits(vector, field, start, count2) {
    const need = Math.ceil(vector.m_BitSize * (start + count2) / 8);
    if (need > vector.m_Data.length) {
      throw new CorruptError(`${this.owner} m_CompressedMesh.${field}: items ${start} to ${start + count2} of ${vector.m_BitSize} bits need ${need} bytes, and m_Data has ${vector.m_Data.length}`);
    }
  }
  /**
   * Upstream `GetTriangles`: each submesh's indices as a triangle list. A
   * strip drops its degenerate triangles and flips every other one's winding;
   * quads split along their first diagonal. Unlike upstream's, each index is
   * offset by its submesh's `baseVertex`.
   *
   * @throws {CorruptError} for an index a `baseVertex` offsets past the
   * mesh's vertices.
   */
  triangles() {
    return this.mesh.m_SubMeshes.map((subMesh2, i) => this.offsetTriangles(subMesh2, i));
  }
  /**
   * One submesh's triangles, each index plus the submesh's `baseVertex`,
   * which Unity adds when it draws (2017.3+, so always set at the 2019.1 floor).
   */
  offsetTriangles(subMesh2, i) {
    const triangles = this.subMeshTriangles(subMesh2, i);
    const base = subMesh2.baseVertex ?? 0;
    if (base === 0)
      return triangles;
    const out = new Uint32Array(triangles.length);
    for (let k = 0; k < triangles.length; k++) {
      const index = triangles[k] + base;
      if (index >= this.vertexCount) {
        throw new CorruptError(`${this.owner} submesh ${i}: index ${index} (${triangles[k]} + baseVertex ${base}) is past the ${this.vertexCount} vertices`);
      }
      out[k] = index;
    }
    return out;
  }
  /** One submesh's part of upstream's `GetTriangles`. */
  subMeshTriangles(subMesh2, i) {
    const buffer = this.indexBuffer;
    const first = Math.floor(subMesh2.firstByte / (this.mesh.m_IndexFormat === 0 ? 2 : 4));
    const { indexCount, topology } = subMesh2;
    let reads;
    if (topology === GfxPrimitiveType.Triangles)
      reads = Math.ceil(indexCount / 3) * 3;
    else if (topology === GfxPrimitiveType.TriangleStrip)
      reads = indexCount >= 3 ? indexCount : 0;
    else if (topology === GfxPrimitiveType.Quads)
      reads = Math.ceil(indexCount / 4) * 4;
    else {
      throw new UnsupportedError("mesh topology", topology, `${this.owner} submesh ${i}: only triangles, strips and quads make faces`);
    }
    if (reads > 0 && first + reads > buffer.length) {
      throw new CorruptError(`${this.owner} submesh ${i}: indices ${first} to ${first + reads} run past the ${buffer.length} of the index buffer`);
    }
    const at = (k) => buffer[first + k];
    if (topology === GfxPrimitiveType.Triangles)
      return buffer.subarray(first, first + reads);
    if (topology === GfxPrimitiveType.Quads) {
      const out2 = new Uint32Array(reads / 4 * 6);
      for (let q = 0; q < reads; q += 4) {
        out2.set([at(q), at(q + 1), at(q + 2), at(q), at(q + 2), at(q + 3)], q / 4 * 6);
      }
      return out2;
    }
    const out = [];
    for (let k = 0; k < reads - 2; k++) {
      const [a, b, c] = [at(k), at(k + 1), at(k + 2)];
      if (a === b || a === c || b === c)
        continue;
      if ((k & 1) === 1)
        out.push(b, a, c);
      else
        out.push(a, b, c);
    }
    return Uint32Array.from(out);
  }
};
function newSkin(count2) {
  return Array.from({ length: count2 }, () => ({ weight: [0, 0, 0, 0], boneIndex: [0, 0, 0, 0] }));
}
function component(view2, at, format, little) {
  switch (format) {
    case 0:
      return view2.getFloat32(at, little);
    case 1:
      return halfToFloat(view2.getUint16(at, little));
    case 2:
      return f(view2.getUint8(at) / 255);
    case 3:
      return Math.max(f(view2.getInt8(at) / 127), -1);
    case 4:
      return f(view2.getUint16(at, little) / 65535);
    case 5:
      return Math.max(f(view2.getInt16(at, little) / 32767), -1);
    case 6:
    case 7:
      return view2.getUint8(at);
    case 8:
    case 9:
      return view2.getInt16(at, little);
    default:
      return view2.getInt32(at, little);
  }
}
function halfToFloat(half) {
  const sign = half & 32768 ? -1 : 1;
  const exponent = half >> 10 & 31;
  const mantissa = half & 1023;
  if (exponent === 0)
    return sign * mantissa * 2 ** -24;
  if (exponent === 31)
    return mantissa ? NaN : sign * Infinity;
  return sign * (1024 + mantissa) * 2 ** (exponent - 25);
}
function bitReader(data, position) {
  let index = Math.floor(position / 8);
  let bit = position % 8;
  return (bits) => {
    let x = 0;
    for (let have = 0; have < bits; ) {
      x |= data[index] >> bit << have;
      const take = Math.min(bits - have, 8 - bit);
      bit += take;
      have += take;
      if (bit === 8) {
        index++;
        bit = 0;
      }
    }
    return x;
  };
}
function readTexture3D(reader) {
  return readLayered(reader, "Texture3D");
}
function readTexture2DArray(reader) {
  return readLayered(reader, "Texture2DArray");
}
function readLayered(reader, owner) {
  refuseBefore2019(reader, owner);
  const base = readTexture$1(reader);
  const { version } = reader;
  const array = owner === "Texture2DArray";
  const v2023_2 = atLeast(version, 2023, 2);
  const out = { ...base };
  out.m_ColorSpace = reader.readInt32();
  out.m_Format = reader.readInt32();
  out.m_Width = reader.readInt32();
  out.m_Height = reader.readInt32();
  out.m_Depth = reader.readInt32();
  out.m_MipCount = reader.readInt32();
  if (array && v2023_2)
    out.m_MipsStripped = reader.readInt32();
  out.m_DataSize = reader.readUInt32();
  out.m_TextureSettings = readTextureSettings(reader);
  if (atLeast(version, 2020, 2))
    out.m_UsageMode = reader.readInt32();
  out.m_IsReadable = readBool$3(reader);
  if (array && v2023_2) {
    out.m_IgnoreMipmapLimit = readBool$3(reader);
    reader.align();
    out.m_MipmapLimitGroupName = readStringField(reader, owner, "m_MipmapLimitGroupName");
  }
  reader.align();
  out["image data"] = reader.readBytes(readCount(reader, "image data byte"));
  reader.align();
  out.m_StreamData = readStreamingInfo(reader, owner);
  if (reader.remaining !== 0) {
    throw new CorruptError(`${owner} ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function readFloat3(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32(), z: reader.readFloat32() };
}
function readFloat4(reader) {
  return readVector4(reader);
}
function readXForm(reader) {
  return { t: readFloat3(reader), q: readFloat4(reader), s: readFloat3(reader) };
}
function readValueArrayConstant(reader, owner) {
  return {
    m_ValueArray: readArray$4(reader, owner, "m_ValueArray", (r2) => ({
      m_ID: r2.readUInt32(),
      m_Type: r2.readUInt32(),
      m_Index: r2.readUInt32()
    }))
  };
}
function readHumanPose(reader, owner) {
  return {
    m_RootX: readXForm(reader),
    m_LookAtPosition: readFloat3(reader),
    m_LookAtWeight: readFloat4(reader),
    m_GoalArray: readArray$4(reader, owner, "m_GoalArray", (r2) => ({
      m_X: readXForm(r2),
      m_WeightT: r2.readFloat32(),
      m_WeightR: r2.readFloat32(),
      m_HintT: readFloat3(r2),
      m_HintWeightT: r2.readFloat32()
    })),
    m_LeftHandPose: readHandPose(reader, owner),
    m_RightHandPose: readHandPose(reader, owner),
    m_DoFArray: readFloats(reader, owner, "m_DoFArray"),
    m_TDoFArray: readArray$4(reader, owner, "m_TDoFArray", readFloat3)
  };
}
function readHandPose(reader, owner) {
  return {
    m_GrabX: readXForm(reader),
    m_DoFArray: readFloats(reader, owner, "m_DoFArray"),
    m_Override: reader.readFloat32(),
    m_CloseOpen: reader.readFloat32(),
    m_InOut: reader.readFloat32(),
    m_Grab: reader.readFloat32()
  };
}
function readFloats(reader, owner, what) {
  return readArray$4(reader, owner, what, (r2) => r2.readFloat32());
}
function readInts$1(reader, owner, what) {
  return readArray$4(reader, owner, what, (r2) => r2.readInt32());
}
function readUInts$1(reader, owner, what) {
  return readArray$4(reader, owner, what, (r2) => r2.readUInt32());
}
function animationLayoutVersion(reader, owner) {
  const stripped = reader.version.every((part) => part === 0);
  if (!stripped && !atLeast(reader.version, 2019, 1)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: the ${owner} reader reads Unity 2019.1 and later, the supported floor; readTypeTree() reads an older one`);
  }
  return layoutVersion$2(reader, owner, 2019, 1);
}
function readBool$1(reader) {
  return reader.readUInt8() !== 0;
}
function readGameObject(reader) {
  animationLayoutVersion(reader, "GameObject");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "GameObject", () => {
    readHeader(reader, out);
    out.m_Tag = reader.readUInt16();
    out.m_IsActive = readBool$1(reader);
    endOfObject(reader, "GameObject");
  });
  return out;
}
function readGameObjectName(reader) {
  animationLayoutVersion(reader, "GameObject");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "GameObject", () => readHeader(reader, out));
  return out.m_Name;
}
function readHeader(reader, out) {
  out.m_Component = readArray$4(reader, "GameObject", "m_Component", (r2) => ({
    component: readPPtr(r2)
  }));
  out.m_Layer = reader.readUInt32();
  out.m_Name = readStringField(reader, "GameObject", "m_Name");
}
function readMonoBehaviour(reader) {
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's MonoBehaviour header holds editor-only fields`);
  }
  const base = readEditorExtension(reader);
  const m_GameObject = readPPtr(reader);
  const m_Enabled = reader.readUInt8();
  reader.align();
  return {
    ...base,
    m_GameObject,
    m_Enabled,
    m_Script: readPPtr(reader),
    m_Name: readStringField(reader, "MonoBehaviour", "m_Name")
  };
}
function readMonoScript(reader) {
  const { version } = reader;
  if (version.every((part) => part === 0)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: a MonoScript's fields depend on the Unity version, and this file does not record one`);
  }
  if (!atLeast(version, 3, 4)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: no known MonoScript layout before Unity 3.4`);
  }
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's MonoScript holds editor-only fields`);
  }
  const base = readNamedObject(reader);
  const out = { ...base };
  out.m_ExecutionOrder = reader.readInt32();
  out.m_PropertiesHash = atLeast(version, 5, 0) ? readHash128(reader) : reader.readUInt32();
  out.m_ClassName = readStringField(reader, "MonoScript", "m_ClassName");
  out.m_Namespace = readStringField(reader, "MonoScript", "m_Namespace");
  out.m_AssemblyName = readStringField(reader, "MonoScript", "m_AssemblyName");
  if (!atLeast(version, 2018, 2))
    out.m_IsEditorScript = reader.readUInt8() !== 0;
  if (reader.remaining !== 0) {
    throw new CorruptError(`MonoScript ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function readHash128(reader) {
  const out = {};
  for (let i = 0; i < 16; i++)
    out[`bytes[${i}]`] = reader.readUInt8();
  return out;
}
function readShader(reader) {
  const version = layoutVersion$1(reader);
  const out = readNamedObject(reader);
  if (!reader.version.every((part) => part === 0)) {
    readFields$2(reader, version, out);
  } else {
    try {
      readFields$2(reader, version, out);
    } catch (error) {
      if (!(error instanceof CorruptError))
        throw error;
      throw refuse$3(reader, `the object does not fit 2019's Shader layout, the only one format 21 allows (${error.message})`);
    }
  }
  return out;
}
function readFields$2(reader, v, out) {
  out.m_ParsedForm = readSerializedShader(reader, v);
  out.platforms = readUInt32s(reader, "platforms");
  const lengths = atLeast(v, 2019, 3) ? (what) => readList(reader, what, (r2) => readUInt32s(r2, `${what} entry`)) : (what) => readUInt32s(reader, what);
  out.offsets = lengths("offsets");
  out.compressedLengths = lengths("compressedLengths");
  out.decompressedLengths = lengths("decompressedLengths");
  out.compressedBlob = readByteArray(reader, "compressedBlob");
  if (since(v, [2022, 2, 0], [2021, 3, 12], [2022, 1, 21])) {
    out.stageCounts = readUInt32s(reader, "stageCounts");
  }
  out.m_Dependencies = readList(reader, "m_Dependencies", readPPtr);
  out.m_NonModifiableTextures = readList(reader, "m_NonModifiableTextures", (r2) => [
    readString(r2, "m_NonModifiableTextures name"),
    readPPtr(r2)
  ]);
  out.m_ShaderIsBaked = readBool(reader, true);
  if (atLeast(v, 6e3, 0))
    out.m_AssetGUID = readGUID(reader);
  if (atLeast(v, 6e3, 3))
    out.m_AssetLocalIdentifierInFile = reader.readInt64();
  endOfObject(reader, "Shader");
}
function layoutVersion$1(reader) {
  const { version, format } = reader;
  let layout = version;
  if (version.every((part) => part === 0)) {
    if (format !== SerializedFileFormatVersion.StoresTypeDependencies) {
      throw refuse$3(reader, `a Shader's layout depends on the Unity version, which this format ${format} file does not record, and its bytes cannot decide it`);
    }
    layout = [2019, 4, 0, 0];
  } else if (!atLeast(version, 2019, 1)) {
    throw refuse$3(reader, "Shaders before Unity 2019.1 are not supported");
  }
  if (reader.platform === BuildTarget.NoTarget) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's Shader has another layout`);
  }
  return layout;
}
function since(v, mainline, ...backports) {
  if (atLeast(v, ...mainline))
    return true;
  return backports.some(([major, minor, patch]) => v[0] === major && v[1] === minor && v[2] >= patch);
}
var hasProgramParameters = (v) => since(v, [2021, 1, 1], [2020, 3, 2]);
function readSerializedShader(reader, v) {
  const out = {
    m_PropInfo: { m_Props: readList(reader, "m_Props", readProperty) },
    m_SubShaders: readList(reader, "m_SubShaders", (r2) => ({
      m_Passes: readList(r2, "m_Passes", (p) => readPass(p, v)),
      m_Tags: readTagMap(r2),
      m_LOD: r2.readInt32()
    }))
  };
  if (atLeast(v, 2021, 2)) {
    out.m_KeywordNames = readStrings$1(reader, "m_KeywordNames");
    out.m_KeywordFlags = readByteArray(reader, "m_KeywordFlags");
  }
  out.m_Name = readString(reader, "m_ParsedForm.m_Name");
  out.m_CustomEditorName = readString(reader, "m_CustomEditorName");
  out.m_FallbackName = readString(reader, "m_FallbackName");
  out.m_Dependencies = readList(reader, "m_ParsedForm.m_Dependencies", (r2) => ({
    from: readString(r2, "m_Dependencies from"),
    to: readString(r2, "m_Dependencies to")
  }));
  if (atLeast(v, 2021, 1)) {
    out.m_CustomEditorForRenderPipelines = readList(reader, "m_CustomEditorForRenderPipelines", (r2) => ({
      customEditorName: readString(r2, "customEditorName"),
      renderPipelineType: readString(r2, "renderPipelineType")
    }));
  }
  out.m_DisableNoSubshadersMessage = readBool(reader, true);
  return out;
}
function readProperty(reader) {
  return {
    m_Name: readString(reader, "m_Props m_Name"),
    m_Description: readString(reader, "m_Description"),
    m_Attributes: readStrings$1(reader, "m_Attributes"),
    m_Type: reader.readInt32(),
    m_Flags: reader.readUInt32(),
    "m_DefValue[0]": reader.readFloat32(),
    "m_DefValue[1]": reader.readFloat32(),
    "m_DefValue[2]": reader.readFloat32(),
    "m_DefValue[3]": reader.readFloat32(),
    m_DefTexture: {
      m_DefaultName: readString(reader, "m_DefaultName"),
      m_TexDim: reader.readInt32()
    }
  };
}
function readPass(reader, v) {
  const out = {};
  if (atLeast(v, 2020, 2) && !atLeast(v, 2023, 1)) {
    out.m_EditorDataHash = readList(reader, "m_EditorDataHash", readHash128);
    out.m_Platforms = readByteArray(reader, "m_Platforms");
    if (!atLeast(v, 2021, 2)) {
      out.m_LocalKeywordMask = readUInt16s(reader, "m_LocalKeywordMask");
      out.m_GlobalKeywordMask = readUInt16s(reader, "m_GlobalKeywordMask");
    }
  }
  out.m_NameIndices = readList(reader, "m_NameIndices", (r2) => [
    readString(r2, "m_NameIndices name"),
    r2.readInt32()
  ]);
  out.m_Type = reader.readInt32();
  out.m_State = readState(reader, v);
  out.m_ProgramMask = reader.readUInt32();
  out.progVertex = readProgram(reader, v);
  out.progFragment = readProgram(reader, v);
  out.progGeometry = readProgram(reader, v);
  out.progHull = readProgram(reader, v);
  out.progDomain = readProgram(reader, v);
  if (atLeast(v, 2019, 3))
    out.progRayTracing = readProgram(reader, v);
  out.m_HasInstancingVariant = readBool(reader, false);
  out.m_HasProceduralInstancingVariant = readBool(reader, false);
  reader.align();
  out.m_UseName = readString(reader, "m_UseName");
  out.m_Name = readString(reader, "m_Name");
  out.m_TextureName = readString(reader, "m_TextureName");
  out.m_Tags = readTagMap(reader);
  if (atLeast(v, 2021, 2) && !atLeast(v, 2022, 1)) {
    out.m_SerializedKeywordStateMask = readUInt16s(reader, "m_SerializedKeywordStateMask");
  }
  return out;
}
function readState(reader, v) {
  const value = () => readFloatValue(reader);
  const stencil = () => ({
    pass: value(),
    fail: value(),
    zFail: value(),
    comp: value()
  });
  const blend = () => ({
    srcBlend: value(),
    destBlend: value(),
    srcBlendAlpha: value(),
    destBlendAlpha: value(),
    blendOp: value(),
    blendOpAlpha: value(),
    colMask: value()
  });
  const out = {
    m_Name: readString(reader, "m_State m_Name"),
    rtBlend0: blend(),
    rtBlend1: blend(),
    rtBlend2: blend(),
    rtBlend3: blend(),
    rtBlend4: blend(),
    rtBlend5: blend(),
    rtBlend6: blend(),
    rtBlend7: blend()
  };
  out.rtSeparateBlend = readBool(reader, true);
  out.zClip = value();
  out.zTest = value();
  out.zWrite = value();
  out.culling = value();
  if (atLeast(v, 2020, 1))
    out.conservative = value();
  out.offsetFactor = value();
  out.offsetUnits = value();
  out.alphaToMask = value();
  out.stencilOp = stencil();
  out.stencilOpFront = stencil();
  out.stencilOpBack = stencil();
  out.stencilReadMask = value();
  out.stencilWriteMask = value();
  out.stencilRef = value();
  out.fogStart = value();
  out.fogEnd = value();
  out.fogDensity = value();
  out.fogColor = {
    x: value(),
    y: value(),
    z: value(),
    w: value(),
    name: readString(reader, "fogColor name")
  };
  out.fogMode = reader.readInt32();
  out.gpuProgramID = reader.readInt32();
  out.m_Tags = readTagMap(reader);
  out.m_LOD = reader.readInt32();
  out.lighting = readBool(reader, true);
  return out;
}
function readFloatValue(reader) {
  return { val: reader.readFloat32(), name: readString(reader, "float value name") };
}
function readProgram(reader, v) {
  const out = {
    m_SubPrograms: readList(reader, "m_SubPrograms", (r2) => readSubProgram(r2, v))
  };
  if (since(v, [2022, 2, 0], [2021, 3, 10], [2022, 1, 13])) {
    out.m_PlayerSubPrograms = readList(reader, "m_PlayerSubPrograms", (r2) => readList(r2, "m_PlayerSubPrograms entry", (p) => ({
      m_BlobIndex: p.readUInt32(),
      m_KeywordIndices: readUInt16s(p, "m_PlayerSubPrograms m_KeywordIndices"),
      m_ShaderRequirements: p.readInt64(),
      m_GpuProgramType: readInt8Aligned(p)
    })));
    out.m_ParameterBlobIndices = readList(reader, "m_ParameterBlobIndices", (r2) => readUInt32s(r2, "m_ParameterBlobIndices entry"));
  }
  if (hasProgramParameters(v))
    out.m_CommonParameters = readParameters(reader, v);
  if (atLeast(v, 2022, 1)) {
    out.m_SerializedKeywordStateMask = readUInt16s(reader, "m_SerializedKeywordStateMask");
  }
  return out;
}
function readSubProgram(reader, v) {
  const m_BlobIndex = reader.readUInt32();
  const m_Channels = readList(reader, "m_Channels", (r2) => ({
    source: r2.readInt8(),
    target: r2.readInt8()
  }));
  reader.align();
  const m_SourceMap = reader.readInt32();
  const out = { m_BlobIndex, m_Channels: { m_Channels, m_SourceMap } };
  if (!atLeast(v, 2021, 2)) {
    out.m_GlobalKeywordIndices = readUInt16s(reader, "m_GlobalKeywordIndices");
    out.m_LocalKeywordIndices = readUInt16s(reader, "m_LocalKeywordIndices");
  } else {
    out.m_KeywordIndices = readUInt16s(reader, "m_KeywordIndices");
  }
  out.m_ShaderHardwareTier = reader.readInt8();
  out.m_GpuProgramType = readInt8Aligned(reader);
  if (hasProgramParameters(v)) {
    out.m_Parameters = readParameters(reader, v);
  } else {
    Object.assign(out, readParameters(reader, v));
  }
  out.m_ShaderRequirements = atLeast(v, 2021, 1) ? reader.readInt64() : reader.readInt32();
  return out;
}
function readParameters(reader, v) {
  const out = {
    m_VectorParams: readList(reader, "m_VectorParams", (r2) => readVector(r2, v)),
    m_MatrixParams: readList(reader, "m_MatrixParams", (r2) => readMatrix(r2, v)),
    m_TextureParams: readList(reader, "m_TextureParams", (r2) => readTexture(r2, v)),
    m_BufferParams: readList(reader, "m_BufferParams", (r2) => readBufferBinding(r2, v)),
    m_ConstantBuffers: readList(reader, "m_ConstantBuffers", (r2) => readConstantBuffer(r2, v)),
    m_ConstantBufferBindings: readList(reader, "m_ConstantBufferBindings", (r2) => readBufferBinding(r2, v)),
    m_UAVParams: readList(reader, "m_UAVParams", (r2) => readUAV(r2, v))
  };
  out.m_Samplers = readList(reader, "m_Samplers", (r2) => {
    const sampler = r2.readUInt32();
    return atLeast(v, 6e3, 6) ? { sampler, m_Binding: readBinding(r2) } : { sampler, bindPoint: r2.readInt32() };
  });
  return out;
}
function readIndex(reader, v) {
  return atLeast(v, 6e3, 6) ? { m_OffsetInConstantBuffer: reader.readInt32() } : { m_Index: reader.readInt32() };
}
function readVector(reader, v) {
  return {
    m_NameIndex: reader.readInt32(),
    ...readIndex(reader, v),
    m_ArraySize: reader.readInt32(),
    m_Type: reader.readInt8(),
    m_Dim: readInt8Aligned(reader)
  };
}
function readMatrix(reader, v) {
  return {
    m_NameIndex: reader.readInt32(),
    ...readIndex(reader, v),
    m_ArraySize: reader.readInt32(),
    m_Type: reader.readInt8(),
    m_RowCount: readInt8Aligned(reader)
  };
}
function readTexture(reader, v) {
  const out = { m_NameIndex: reader.readInt32() };
  if (atLeast(v, 6e3, 6)) {
    out.m_Binding = readBinding(reader);
    out.m_SamplerBinding = readBinding(reader);
  } else {
    out.m_Index = reader.readInt32();
    out.m_SamplerIndex = reader.readInt32();
  }
  out.m_MultiSampled = readBool(reader, false);
  out.m_Dim = readInt8Aligned(reader);
  return out;
}
function readBufferBinding(reader, v) {
  const out = { m_NameIndex: reader.readInt32() };
  if (atLeast(v, 6e3, 6))
    out.m_Binding = readBinding(reader);
  else
    out.m_Index = reader.readInt32();
  if (atLeast(v, 2020, 1))
    out.m_ArraySize = reader.readInt32();
  if (atLeast(v, 6e3, 6))
    out.m_ResourceType = reader.readInt32();
  return out;
}
function readConstantBuffer(reader, v) {
  const out = {
    m_NameIndex: reader.readInt32(),
    m_MatrixParams: readList(reader, "m_MatrixParams", (r2) => readMatrix(r2, v)),
    m_VectorParams: readList(reader, "m_VectorParams", (r2) => readVector(r2, v))
  };
  out.m_StructParams = readList(reader, "m_StructParams", (r2) => ({
    m_NameIndex: r2.readInt32(),
    ...readIndex(r2, v),
    m_ArraySize: r2.readInt32(),
    m_StructSize: r2.readInt32(),
    m_VectorMembers: readList(r2, "m_VectorMembers", (m) => readVector(m, v)),
    m_MatrixMembers: readList(r2, "m_MatrixMembers", (m) => readMatrix(m, v))
  }));
  out.m_Size = reader.readInt32();
  if (hasProgramParameters(v))
    out.m_IsPartialCB = readBool(reader, true);
  return out;
}
function readUAV(reader, v) {
  const m_NameIndex = reader.readInt32();
  return atLeast(v, 6e3, 6) ? { m_NameIndex, m_Binding: readBinding(reader), m_OriginalBinding: readBinding(reader) } : { m_NameIndex, m_Index: reader.readInt32(), m_OriginalIndex: reader.readInt32() };
}
function readBinding(reader) {
  return { m_EncodedData: reader.readUInt32(), m_Slot: reader.readUInt32() };
}
function readTagMap(reader) {
  return {
    tags: readList(reader, "tags", (r2) => [
      readString(r2, "tag name"),
      readString(r2, "tag value")
    ])
  };
}
function readList(reader, what, element) {
  return readArray$4(reader, "Shader", what, element);
}
function readString(reader, what) {
  return readStringField(reader, "Shader", what);
}
function readStrings$1(reader, what) {
  return readList(reader, what, (r2) => readString(r2, `${what} element`));
}
function readByteArray(reader, what) {
  const bytes = reader.readBytes(readCount(reader, `Shader ${reader.pathId} ${what} byte`));
  reader.align();
  return bytes;
}
function readUInt16s(reader, what) {
  const out = readList(reader, what, (r2) => r2.readUInt16());
  reader.align();
  return out;
}
function readUInt32s(reader, what) {
  return readList(reader, what, (r2) => r2.readUInt32());
}
function readInt8Aligned(reader) {
  const value = reader.readInt8();
  reader.align();
  return value;
}
function readBool(reader, aligned) {
  const value = reader.readUInt8() !== 0;
  if (aligned)
    reader.align();
  return value;
}
function refuse$3(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
var ALIGN_BYTES = 16384;
var BYTE_TYPES = /* @__PURE__ */ new Set(["UInt8", "SInt8", "char"]);
var suppliers = /* @__PURE__ */ new WeakMap();
function setTypeTreeSupplier(reader, supply) {
  suppliers.set(reader, supply);
}
function typeTreeOf(reader) {
  const own = reader.serializedType?.nodes;
  if (own && own.length > 0)
    return { nodes: own };
  return suppliers.get(reader)?.() ?? null;
}
function readTypeTree(reader) {
  const found = typeTreeOf(reader);
  if (found === null) {
    throw new UnsupportedError("object without a type tree", `class ${reader.type}, path id ${reader.pathId}`, "the file was built without type trees");
  }
  const walk = { reader, refTrees: /* @__PURE__ */ new Map(), classHasRegistry: false, script: found.script };
  try {
    reader.position = 0;
    const value = readClass(walk, tree(found.nodes), 0);
    if (reader.position !== reader.byteSize) {
      throw new CorruptError(`type tree of object ${reader.pathId} (class ${reader.type}) read ${reader.position} bytes but expected ${reader.byteSize} bytes`);
    }
    return value;
  } catch (error) {
    if (found.script === void 0 || !(error instanceof CorruptError))
      throw error;
    throw new CorruptError(`supplied type tree of script ${found.script} does not fit object ${reader.pathId}: ` + error.message);
  }
}
function readTypeTreeName(reader) {
  const nodes = typeTreeOf(reader)?.nodes;
  if (nodes === void 0)
    return void 0;
  let t2 = trees.get(nodes);
  if (!t2) {
    t2 = tree(nodes);
    trees.set(nodes, t2);
  }
  let at = -1;
  for (let c = 1; c < t2.end[0]; c = t2.end[c]) {
    if (t2.nodes[c].name === "m_Name" && t2.nodes[c].type === "string") {
      at = c;
      break;
    }
  }
  if (at < 0)
    return void 0;
  const walk = { reader, refTrees: /* @__PURE__ */ new Map(), classHasRegistry: false, script: void 0 };
  reader.position = 0;
  for (let c = 1; c < at; c = t2.end[c]) {
    const child = t2.nodes[c];
    if (child.type === "ManagedReferencesRegistry") {
      if (walk.classHasRegistry)
        continue;
      walk.classHasRegistry = true;
    }
    readValue(walk, t2, c);
  }
  return readValue(walk, t2, at);
}
var trees = /* @__PURE__ */ new WeakMap();
function tree(nodes) {
  const end = new Array(nodes.length);
  const open = [];
  for (let i = 0; i < nodes.length; i++) {
    const level = nodes[i].level;
    while (open.length > 0 && nodes[open[open.length - 1]].level >= level) {
      end[open.pop()] = i;
    }
    open.push(i);
  }
  for (const i of open)
    end[i] = nodes.length;
  return { nodes, end };
}
function readValue(walk, t2, i) {
  const { reader } = walk;
  const node = t2.nodes[i];
  let align = (node.metaFlag & ALIGN_BYTES) !== 0;
  let value;
  switch (node.type) {
    case "SInt8":
      value = reader.readInt8();
      break;
    case "UInt8":
    // Upstream reads 2 bytes (a C# char); the node is 1 byte, as UnityPy reads it.
    case "char":
      value = reader.readUInt8();
      break;
    case "short":
    case "SInt16":
      value = reader.readInt16();
      break;
    case "UInt16":
    case "unsigned short":
      value = reader.readUInt16();
      break;
    case "int":
    case "SInt32":
      value = reader.readInt32();
      break;
    case "UInt32":
    case "unsigned int":
    case "Type*":
      value = reader.readUInt32();
      break;
    case "long long":
    case "SInt64":
      value = reader.readInt64();
      break;
    case "UInt64":
    case "unsigned long long":
    case "FileSize":
      value = reader.readUInt64();
      break;
    case "float":
      value = reader.readFloat32();
      break;
    case "double":
      value = reader.readFloat64();
      break;
    case "bool":
      value = reader.readUInt8() !== 0;
      break;
    case "string":
      value = reader.readAlignedString();
      break;
    case "TypelessData":
      value = reader.readBytes(readCount(reader, `"${node.name}" TypelessData byte`));
      break;
    default: {
      const child = i + 1;
      if (child < t2.end[i] && t2.nodes[child].type === "Array") {
        if ((t2.nodes[child].metaFlag & ALIGN_BYTES) !== 0)
          align = true;
        value = readArray$3(walk, t2, child, node.type === "map");
      } else if (node.type === "pair") {
        value = readPair(walk, t2, i);
      } else if (node.type === "ReferencedObject") {
        value = readReferencedObject(walk, t2, i).value;
      } else if (node.type === "ManagedReferencesRegistry") {
        value = readRegistry(walk, t2, i);
      } else if (node.type === "EntityId" && child >= t2.end[i]) {
        value = readEntityId(walk.reader, node);
      } else {
        value = readClass(walk, t2, i);
      }
    }
  }
  if (align)
    reader.align(4);
  return value;
}
function readEntityId(reader, node) {
  if (node.byteSize === 4)
    return reader.readInt32();
  if (node.byteSize === 8)
    return reader.readUInt64();
  throw new UnsupportedError("EntityId size", node.byteSize, `"${node.name}" of object ${reader.pathId}: Unity writes 4 or 8 bytes`);
}
function readClass(walk, t2, i) {
  const outer = walk.classHasRegistry;
  const out = {};
  for (let c = i + 1; c < t2.end[i]; c = t2.end[c]) {
    const child = t2.nodes[c];
    if (child.type === "ManagedReferencesRegistry") {
      if (walk.classHasRegistry)
        continue;
      walk.classHasRegistry = true;
    }
    setField(out, child.name, readValue(walk, t2, c));
  }
  walk.classHasRegistry = outer;
  return out;
}
function readArray$3(walk, t2, arrayIndex, isMap) {
  const { reader } = walk;
  const sizeIndex = arrayIndex + 1;
  const arrayEnd = t2.end[arrayIndex];
  const element = sizeIndex < arrayEnd ? t2.end[sizeIndex] : arrayEnd;
  if (element >= arrayEnd) {
    throw new CorruptError(`type tree Array "${t2.nodes[arrayIndex].name}" lacks its size or element node`);
  }
  const elementNode = t2.nodes[element];
  const count2 = readCount(reader, `"${t2.nodes[arrayIndex - 1].name}" array element`);
  if (BYTE_TYPES.has(elementNode.type) && (elementNode.metaFlag & ALIGN_BYTES) === 0) {
    return reader.readBytes(count2);
  }
  const values = [];
  for (let k = 0; k < count2; k++) {
    const pairOfMap = isMap && elementNode.type === "pair";
    values.push(pairOfMap ? readPair(walk, t2, element) : readValue(walk, t2, element));
  }
  return values;
}
function readPair(walk, t2, i) {
  const first = i + 1;
  const second = t2.end[first];
  if (first >= t2.end[i] || second >= t2.end[i]) {
    throw new CorruptError(`type tree pair "${t2.nodes[i].name}" lacks its first or second node`);
  }
  return [readValue(walk, t2, first), readValue(walk, t2, second)];
}
var TERMINUS = { class: "Terminus", ns: "UnityEngine.DMAT", asm: "FAKE_ASM" };
function readReferencedObject(walk, t2, i) {
  const out = {};
  for (let c = i + 1; c < t2.end[i]; c = t2.end[c]) {
    const child = t2.nodes[c];
    if (child.type !== "ReferencedObjectData") {
      setField(out, child.name, readValue(walk, t2, c));
      continue;
    }
    const type = out.type;
    const cls = type?.class;
    const ns = type?.ns;
    const asm = type?.asm;
    if (cls === TERMINUS.class && ns === TERMINUS.ns && asm === TERMINUS.asm) {
      return { value: out, terminus: true };
    }
    if (cls === "")
      continue;
    setField(out, child.name, readRefData(walk, cls, ns, asm));
  }
  return { value: out, terminus: false };
}
function readRefData(walk, cls, ns, asm) {
  const { reader } = walk;
  if (walk.script !== void 0) {
    throw new UnsupportedError("[SerializeReference] data without a type tree", walk.script, `object ${reader.pathId} references "${String(cls)}" "${String(ns)}" "${String(asm)}"`);
  }
  const refType = reader.refTypes.find((r2) => r2.className === cls && r2.namespace === ns && r2.assemblyName === asm);
  if (!refType) {
    throw new CorruptError(`object ${reader.pathId} references [SerializeReference] type "${String(cls)}" "${String(ns)}" "${String(asm)}", which the file does not declare`);
  }
  if (refType.nodes === null || refType.nodes.length === 0) {
    throw new UnsupportedError("ref type without a type tree", String(cls));
  }
  let t2 = walk.refTrees.get(refType);
  if (!t2) {
    t2 = tree(refType.nodes);
    walk.refTrees.set(refType, t2);
  }
  return readValue(walk, t2, 0);
}
function readRegistry(walk, t2, i) {
  const out = {};
  for (let c = i + 1; c < t2.end[i]; c = t2.end[c]) {
    const child = t2.nodes[c];
    if (child.type !== "ReferencedObject") {
      setField(out, child.name, readValue(walk, t2, c));
      continue;
    }
    const align = (child.metaFlag & ALIGN_BYTES) !== 0;
    for (let k = 0; ; k++) {
      const entry = readReferencedObject(walk, t2, c);
      if (align)
        walk.reader.align(4);
      if (entry.terminus)
        break;
      setField(out, k.toString(16).toUpperCase().padStart(8, "0"), entry.value);
    }
  }
  return out;
}
function setField(target, name, value) {
  if (name === "__proto__") {
    Object.defineProperty(target, name, {
      value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  } else {
    target[name] = value;
  }
}
function readAnimation(reader) {
  const version = animationLayoutVersion(reader, "Animation");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "Animation", () => readAnimationFields(reader, version, out));
  return out;
}
function readAnimationFields(reader, version, out) {
  out.m_GameObject = readPPtr(reader);
  out.m_Enabled = reader.readUInt8();
  reader.align();
  out.m_Animation = readPPtr(reader);
  out.m_Animations = readArray$4(reader, "Animation", "m_Animations", readPPtr);
  out.m_WrapMode = reader.readInt32();
  out.m_PlayAutomatically = readBool$1(reader);
  out.m_AnimatePhysics = readBool$1(reader);
  reader.align();
  if (atLeast(version, 2023, 1))
    out.m_UpdateMode = reader.readInt32();
  out.m_CullingType = reader.readInt32();
  endOfObject(reader, "Animation");
}
var OWNER$2 = "AnimationClip";
function readAnimationClip(reader) {
  const version = animationLayoutVersion(reader, OWNER$2);
  const out = readNamedObject(reader);
  assumingLayout(reader, OWNER$2, () => readClipFields(reader, version, out));
  return out;
}
function readClipFields(reader, version, out) {
  out.m_Legacy = readBool$1(reader);
  out.m_Compressed = readBool$1(reader);
  out.m_UseHighQualityCurve = readBool$1(reader);
  reader.align();
  out.m_RotationCurves = curves(reader, "m_RotationCurves", (r2) => ({
    curve: readCurve(r2, readFloat4),
    path: readStringField(r2, OWNER$2, "path")
  }));
  out.m_CompressedRotationCurves = curves(reader, "m_CompressedRotationCurves", (r2) => {
    const m_Path = readStringField(r2, OWNER$2, "m_Path");
    const m_Times = {
      m_NumItems: r2.readUInt32(),
      m_Data: readBytes(r2, "m_Times"),
      m_BitSize: readUInt8Aligned(r2)
    };
    const m_Values = { m_NumItems: r2.readUInt32(), m_Data: readBytes(r2, "m_Values") };
    const m_Slopes = {
      m_NumItems: r2.readUInt32(),
      m_Range: r2.readFloat32(),
      m_Start: r2.readFloat32(),
      m_Data: readBytes(r2, "m_Slopes"),
      m_BitSize: readUInt8Aligned(r2)
    };
    return {
      m_Path,
      m_Times,
      m_Values,
      m_Slopes,
      m_PreInfinity: r2.readInt32(),
      m_PostInfinity: r2.readInt32()
    };
  });
  const vector3Curve = (r2) => ({
    curve: readCurve(r2, readFloat3),
    path: readStringField(r2, OWNER$2, "path")
  });
  out.m_EulerCurves = curves(reader, "m_EulerCurves", vector3Curve);
  out.m_PositionCurves = curves(reader, "m_PositionCurves", vector3Curve);
  out.m_ScaleCurves = curves(reader, "m_ScaleCurves", vector3Curve);
  const flags = atLeast(version, 2022, 2);
  out.m_FloatCurves = curves(reader, "m_FloatCurves", (r2) => {
    const curve = {
      curve: readCurve(r2, (k) => k.readFloat32()),
      attribute: readStringField(r2, OWNER$2, "attribute"),
      path: readStringField(r2, OWNER$2, "path"),
      classID: r2.readUInt32(),
      script: readPPtr(r2)
    };
    if (flags)
      curve.flags = r2.readInt32();
    return curve;
  });
  out.m_PPtrCurves = curves(reader, "m_PPtrCurves", (r2) => {
    const keys = readArray$4(r2, OWNER$2, "curve", (k) => ({ time: k.readFloat32(), value: readPPtr(k) }));
    r2.align();
    const curve = {
      curve: keys,
      attribute: readStringField(r2, OWNER$2, "attribute"),
      path: readStringField(r2, OWNER$2, "path"),
      classID: r2.readUInt32(),
      script: readPPtr(r2)
    };
    if (flags)
      curve.flags = r2.readInt32();
    return curve;
  });
  out.m_SampleRate = reader.readFloat32();
  out.m_WrapMode = reader.readInt32();
  out.m_Bounds = { m_Center: readFloat3(reader), m_Extent: readFloat3(reader) };
  out.m_MuscleClipSize = reader.readUInt32();
  out.m_MuscleClip = readMuscleClip(reader, version);
  out.m_ClipBindingConstant = readBindings(reader, version);
  out.m_HasGenericRootTransform = readBool$1(reader);
  out.m_HasMotionFloatCurves = readBool$1(reader);
  reader.align();
  out.m_Events = curves(reader, "m_Events", (r2) => ({
    time: r2.readFloat32(),
    functionName: readStringField(r2, OWNER$2, "functionName"),
    data: readStringField(r2, OWNER$2, "data"),
    objectReferenceParameter: readPPtr(r2),
    floatParameter: r2.readFloat32(),
    intParameter: r2.readInt32(),
    messageOptions: r2.readInt32()
  }));
  endOfObject(reader, OWNER$2);
}
function curves(reader, what, element) {
  const out = readArray$4(reader, OWNER$2, what, element);
  reader.align();
  return out;
}
function readCurve(reader, value) {
  const m_Curve = readArray$4(reader, OWNER$2, "m_Curve", (r2) => ({
    time: r2.readFloat32(),
    value: value(r2),
    inSlope: value(r2),
    outSlope: value(r2),
    weightedMode: r2.readInt32(),
    inWeight: value(r2),
    outWeight: value(r2)
  }));
  reader.align();
  return {
    m_Curve,
    m_PreInfinity: reader.readInt32(),
    m_PostInfinity: reader.readInt32(),
    m_RotationOrder: reader.readInt32()
  };
}
function readBytes(reader, what) {
  const bytes = reader.readBytes(readCount(reader, `${OWNER$2} ${reader.pathId} ${what} byte`));
  reader.align();
  return bytes;
}
function readUInt8Aligned(reader) {
  const value = reader.readUInt8();
  reader.align();
  return value;
}
function readMuscleClip(reader, version) {
  const head = {
    m_DeltaPose: readHumanPose(reader, OWNER$2),
    m_StartX: readXForm(reader),
    m_StopX: readXForm(reader),
    m_LeftFootStartX: readXForm(reader),
    m_RightFootStartX: readXForm(reader),
    m_AverageSpeed: readFloat3(reader)
  };
  const data = readUInts$1(reader, OWNER$2, "m_StreamedClip.data");
  const m_StreamedClip = splitCurveCount(version) ? { data, curveCount: reader.readUInt16(), discreteCurveCount: reader.readUInt16() } : { data, curveCount: reader.readUInt32() };
  const m_DenseClip = {
    m_FrameCount: reader.readInt32(),
    m_CurveCount: reader.readUInt32(),
    m_SampleRate: reader.readFloat32(),
    m_BeginTime: reader.readFloat32(),
    m_SampleArray: readFloats(reader, OWNER$2, "m_SampleArray")
  };
  const clip = {
    ...head,
    m_Clip: {
      data: {
        m_StreamedClip,
        m_DenseClip,
        m_ConstantClip: { data: readFloats(reader, OWNER$2, "m_ConstantClip.data") }
      }
    },
    m_StartTime: reader.readFloat32(),
    m_StopTime: reader.readFloat32(),
    m_OrientationOffsetY: reader.readFloat32(),
    m_Level: reader.readFloat32(),
    m_CycleOffset: reader.readFloat32(),
    m_AverageAngularSpeed: reader.readFloat32(),
    m_IndexArray: readInts$1(reader, OWNER$2, "m_IndexArray"),
    m_ValueArrayDelta: readArray$4(reader, OWNER$2, "m_ValueArrayDelta", (r2) => ({
      m_Start: r2.readFloat32(),
      m_Stop: r2.readFloat32()
    })),
    m_ValueArrayReferencePose: readFloats(reader, OWNER$2, "m_ValueArrayReferencePose"),
    m_Mirror: readBool$1(reader),
    m_LoopTime: readBool$1(reader),
    m_LoopBlend: readBool$1(reader),
    m_LoopBlendOrientation: readBool$1(reader),
    m_LoopBlendPositionY: readBool$1(reader),
    m_LoopBlendPositionXZ: readBool$1(reader),
    m_StartAtOrigin: readBool$1(reader),
    m_KeepOriginalOrientation: readBool$1(reader),
    m_KeepOriginalPositionY: readBool$1(reader),
    m_KeepOriginalPositionXZ: readBool$1(reader),
    m_HeightFromFeet: readBool$1(reader)
  };
  reader.align();
  return clip;
}
function splitCurveCount(version) {
  return patchFrom(version, 2022, 3, 19) || patchFrom(version, 2023, 2, 8) || atLeast(version, 2023, 3);
}
function readBindings(reader, version) {
  const genericBindings = readArray$4(reader, OWNER$2, "genericBindings", (r2) => {
    const binding2 = {
      path: r2.readUInt32(),
      attribute: r2.readUInt32(),
      script: readPPtr(r2),
      typeID: r2.readInt32(),
      customType: r2.readUInt8(),
      isPPtrCurve: r2.readUInt8()
    };
    if (atLeast(version, 2022, 1))
      binding2.isIntCurve = r2.readUInt8();
    if (atLeast(version, 2022, 2))
      binding2.isSerializeReferenceCurve = r2.readUInt8();
    if (atLeast(version, 6e3, 5))
      binding2.metaData = r2.readUInt16();
    r2.align();
    return binding2;
  });
  reader.align();
  const pptrCurveMapping = readArray$4(reader, OWNER$2, "pptrCurveMapping", readPPtr);
  reader.align();
  return { genericBindings, pptrCurveMapping };
}
function readAnimator(reader) {
  const version = animationLayoutVersion(reader, "Animator");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "Animator", () => readAnimatorFields(reader, version, out));
  return out;
}
function readAnimatorFields(reader, version, out) {
  out.m_GameObject = readPPtr(reader);
  out.m_Enabled = reader.readUInt8();
  reader.align();
  out.m_Avatar = readPPtr(reader);
  out.m_Controller = readPPtr(reader);
  out.m_CullingMode = reader.readInt32();
  out.m_UpdateMode = reader.readInt32();
  out.m_ApplyRootMotion = readBool$1(reader);
  out.m_LinearVelocityBlending = readBool$1(reader);
  if (patchFrom(version, 2020, 3, 43) || atLeast(version, 2021, 2)) {
    out.m_StabilizeFeet = readBool$1(reader);
  }
  if (atLeast(version, 2023, 1))
    out.m_AnimatePhysics = readBool$1(reader);
  reader.align();
  out.m_HasTransformHierarchy = readBool$1(reader);
  out.m_AllowConstantClipSamplingOptimization = readBool$1(reader);
  const renamed = patchFrom(version, 2020, 3, 43) || patchFrom(version, 2021, 3, 16) || patchFrom(version, 2022, 1, 24) || atLeast(version, 2022, 2);
  if (renamed)
    out.m_KeepAnimatorStateOnDisable = readBool$1(reader);
  else
    out.m_KeepAnimatorControllerStateOnDisable = readBool$1(reader);
  if (patchFrom(version, 2020, 3, 46) || patchFrom(version, 2021, 3, 20) || atLeast(version, 2022, 2, 9)) {
    out.m_WriteDefaultValuesOnDisable = readBool$1(reader);
  }
  reader.align();
  endOfObject(reader, "Animator");
}
function readAvatar(reader) {
  animationLayoutVersion(reader, "Avatar");
  const out = readNamedObject(reader);
  assumingLayout(reader, "Avatar", () => {
    out.m_AvatarSize = reader.readUInt32();
    out.m_Avatar = readAvatarConstant(reader);
    out.m_TOS = readTOS(reader, "Avatar");
    out.m_HumanDescription = readHumanDescription(reader);
    endOfObject(reader, "Avatar");
  });
  return out;
}
function readTOS(reader, owner) {
  return readArray$4(reader, owner, "m_TOS", (r2) => [
    r2.readUInt32(),
    readStringField(r2, owner, "m_TOS")
  ]);
}
var OWNER$1 = "Avatar";
function readAvatarConstant(reader) {
  return {
    m_AvatarSkeleton: { data: readSkeleton(reader) },
    m_AvatarSkeletonPose: { data: readSkeletonPose(reader) },
    m_DefaultPose: { data: readSkeletonPose(reader) },
    m_SkeletonNameIDArray: readUInts(reader, "m_SkeletonNameIDArray"),
    m_Human: { data: readHuman(reader) },
    m_HumanSkeletonIndexArray: readInts(reader, "m_HumanSkeletonIndexArray"),
    m_HumanSkeletonReverseIndexArray: readInts(reader, "m_HumanSkeletonReverseIndexArray"),
    m_RootMotionBoneIndex: reader.readInt32(),
    m_RootMotionBoneX: readXForm(reader),
    m_RootMotionSkeleton: { data: readSkeleton(reader) },
    m_RootMotionSkeletonPose: { data: readSkeletonPose(reader) },
    m_RootMotionSkeletonIndexArray: readInts(reader, "m_RootMotionSkeletonIndexArray")
  };
}
function readSkeleton(reader) {
  return {
    m_Node: readArray$4(reader, OWNER$1, "m_Node", (r2) => ({
      m_ParentId: r2.readInt32(),
      m_AxesId: r2.readInt32()
    })),
    m_ID: readUInts(reader, "m_ID"),
    m_AxesArray: readArray$4(reader, OWNER$1, "m_AxesArray", (r2) => ({
      m_PreQ: readFloat4(r2),
      m_PostQ: readFloat4(r2),
      m_Sgn: readFloat3(r2),
      m_Limit: { m_Min: readFloat3(r2), m_Max: readFloat3(r2) },
      m_Length: r2.readFloat32(),
      m_Type: r2.readUInt32()
    }))
  };
}
function readSkeletonPose(reader) {
  return { m_X: readArray$4(reader, OWNER$1, "m_X", readXForm) };
}
function readHuman(reader) {
  const human2 = {
    m_RootX: readXForm(reader),
    m_Skeleton: { data: readSkeleton(reader) },
    m_SkeletonPose: { data: readSkeletonPose(reader) },
    m_LeftHand: { data: { m_HandBoneIndex: readInts(reader, "m_HandBoneIndex") } },
    m_RightHand: { data: { m_HandBoneIndex: readInts(reader, "m_HandBoneIndex") } },
    m_HumanBoneIndex: readInts(reader, "m_HumanBoneIndex"),
    m_HumanBoneMass: readFloats(reader, OWNER$1, "m_HumanBoneMass"),
    m_Scale: reader.readFloat32(),
    m_ArmTwist: reader.readFloat32(),
    m_ForeArmTwist: reader.readFloat32(),
    m_UpperLegTwist: reader.readFloat32(),
    m_LegTwist: reader.readFloat32(),
    m_ArmStretch: reader.readFloat32(),
    m_LegStretch: reader.readFloat32(),
    m_FeetSpacing: reader.readFloat32(),
    m_HasLeftHand: readBool$1(reader),
    m_HasRightHand: readBool$1(reader),
    m_HasTDoF: readBool$1(reader)
  };
  reader.align();
  return human2;
}
function readHumanDescription(reader) {
  const m_Human = readArray$4(reader, OWNER$1, "m_Human", (r2) => {
    const bone = {
      m_BoneName: readStringField(r2, OWNER$1, "m_BoneName"),
      m_HumanName: readStringField(r2, OWNER$1, "m_HumanName"),
      m_Limit: {
        m_Min: readFloat3(r2),
        m_Max: readFloat3(r2),
        m_Value: readFloat3(r2),
        m_Length: r2.readFloat32(),
        m_Modified: readBool$1(r2)
      }
    };
    r2.align();
    return bone;
  });
  const m_Skeleton = readArray$4(reader, OWNER$1, "m_Skeleton", (r2) => ({
    m_Name: readStringField(r2, OWNER$1, "m_Name"),
    m_ParentName: readStringField(r2, OWNER$1, "m_ParentName"),
    m_Position: readFloat3(r2),
    m_Rotation: readFloat4(r2),
    m_Scale: readFloat3(r2)
  }));
  const description = {
    m_Human,
    m_Skeleton,
    m_ArmTwist: reader.readFloat32(),
    m_ForeArmTwist: reader.readFloat32(),
    m_UpperLegTwist: reader.readFloat32(),
    m_LegTwist: reader.readFloat32(),
    m_ArmStretch: reader.readFloat32(),
    m_LegStretch: reader.readFloat32(),
    m_FeetSpacing: reader.readFloat32(),
    m_GlobalScale: reader.readFloat32(),
    m_RootMotionBoneName: readStringField(reader, OWNER$1, "m_RootMotionBoneName"),
    m_HasTranslationDoF: readBool$1(reader),
    m_HasExtraRoot: readBool$1(reader),
    m_SkeletonHasParents: readBool$1(reader)
  };
  reader.align();
  return description;
}
function readInts(reader, what) {
  return readInts$1(reader, OWNER$1, what);
}
function readUInts(reader, what) {
  return readUInts$1(reader, OWNER$1, what);
}
function readAnimatorController(reader) {
  const version = animationLayoutVersion(reader, "AnimatorController");
  const out = readNamedObject(reader);
  assumingLayout(reader, OWNER, () => {
    if (atLeast(version, 6e3, 4)) {
      out.m_EvaluateTransitionsOnStart = readBool$1(reader);
      reader.align();
    }
    out.m_ControllerSize = reader.readUInt32();
    out.m_Controller = readControllerConstant(reader, version);
    out.m_TOS = readTOS(reader, OWNER);
    out.m_AnimationClips = readArray$4(reader, OWNER, "m_AnimationClips", readPPtr);
    out.m_StateMachineBehaviourVectorDescription = {
      m_StateMachineBehaviourRanges: readArray$4(reader, OWNER, "m_StateMachineBehaviourRanges", (r2) => [
        { m_StateID: r2.readUInt32(), m_LayerIndex: r2.readInt32() },
        { m_StartIndex: r2.readUInt32(), m_Count: r2.readUInt32() }
      ]),
      m_StateMachineBehaviourIndices: readUInts$1(reader, OWNER, "m_StateMachineBehaviourIndices")
    };
    out.m_StateMachineBehaviours = readArray$4(reader, OWNER, "m_StateMachineBehaviours", readPPtr);
    out.m_MultiThreadedStateMachine = readBool$1(reader);
    reader.align();
    endOfObject(reader, OWNER);
  });
  return out;
}
var OWNER = "AnimatorController";
function readOffsetPtrs(reader, what, element) {
  return readArray$4(reader, OWNER, what, (r2) => ({ data: element(r2) }));
}
function readControllerConstant(reader, version) {
  return {
    m_LayerArray: readOffsetPtrs(reader, "m_LayerArray", readLayerConstant),
    m_StateMachineArray: readOffsetPtrs(reader, "m_StateMachineArray", (r2) => readStateMachineConstant(r2, version)),
    m_Values: { data: readValueArrayConstant(reader, OWNER) },
    m_DefaultValues: { data: readValueArray(reader, version) }
  };
}
function readLayerConstant(reader) {
  const layer = {
    m_StateMachineIndex: reader.readUInt32(),
    m_StateMachineSynchronizedLayerIndex: reader.readUInt32(),
    m_BodyMask: {
      word0: reader.readUInt32(),
      word1: reader.readUInt32(),
      word2: reader.readUInt32()
    },
    m_SkeletonMask: {
      data: {
        m_Data: readArray$4(reader, OWNER, "m_SkeletonMask", (r2) => ({
          m_PathHash: r2.readUInt32(),
          m_Weight: r2.readFloat32()
        }))
      }
    },
    m_Binding: reader.readUInt32(),
    "(int&)m_LayerBlendingMode": reader.readInt32(),
    m_DefaultWeight: reader.readFloat32(),
    m_IKPass: readBool$1(reader),
    m_SyncedLayerAffectsTiming: readBool$1(reader)
  };
  reader.align();
  return layer;
}
function readConditions(reader) {
  return readOffsetPtrs(reader, "m_ConditionConstantArray", (r2) => ({
    m_ConditionMode: r2.readUInt32(),
    m_EventID: r2.readUInt32(),
    m_EventThreshold: r2.readFloat32(),
    m_ExitTime: r2.readFloat32()
  }));
}
function readTransitionConstant(reader) {
  const m_ConditionConstantArray = readConditions(reader);
  const m_DestinationState = reader.readUInt32();
  const m_FullPathID = reader.readUInt32();
  const m_ID = reader.readUInt32();
  const m_UserID = reader.readUInt32();
  const m_TransitionDuration = reader.readFloat32();
  const m_TransitionOffset = reader.readFloat32();
  const m_ExitTime = reader.readFloat32();
  const m_HasExitTime = readBool$1(reader);
  const m_HasFixedDuration = readBool$1(reader);
  reader.align();
  const m_InterruptionSource = reader.readInt32();
  const m_OrderedInterruption = readBool$1(reader);
  const m_CanTransitionToSelf = readBool$1(reader);
  reader.align();
  return {
    m_ConditionConstantArray,
    m_DestinationState,
    m_FullPathID,
    m_ID,
    m_UserID,
    m_TransitionDuration,
    m_TransitionOffset,
    m_ExitTime,
    m_HasExitTime,
    m_HasFixedDuration,
    m_InterruptionSource,
    m_OrderedInterruption,
    m_CanTransitionToSelf
  };
}
function readBlendTreeNodeConstant(reader) {
  const m_BlendType = reader.readUInt32();
  const m_BlendEventID = reader.readUInt32();
  const m_BlendEventYID = reader.readUInt32();
  const m_ChildIndices = readUInts$1(reader, OWNER, "m_ChildIndices");
  const m_Blend1dData = {
    data: { m_ChildThresholdArray: readFloats(reader, OWNER, "m_ChildThresholdArray") }
  };
  const m_Blend2dData = {
    data: {
      m_ChildPositionArray: readArray$4(reader, OWNER, "m_ChildPositionArray", readVector2$2),
      m_ChildMagnitudeArray: readFloats(reader, OWNER, "m_ChildMagnitudeArray"),
      m_ChildPairVectorArray: readArray$4(reader, OWNER, "m_ChildPairVectorArray", readVector2$2),
      m_ChildPairAvgMagInvArray: readFloats(reader, OWNER, "m_ChildPairAvgMagInvArray"),
      m_ChildNeighborListArray: readArray$4(reader, OWNER, "m_ChildNeighborListArray", (r2) => ({
        m_NeighborArray: readUInts$1(r2, OWNER, "m_NeighborArray")
      }))
    }
  };
  const m_ChildBlendEventIDArray = readUInts$1(reader, OWNER, "m_ChildBlendEventIDArray");
  const m_NormalizedBlendValues = readBool$1(reader);
  reader.align();
  const node = {
    m_BlendType,
    m_BlendEventID,
    m_BlendEventYID,
    m_ChildIndices,
    m_Blend1dData,
    m_Blend2dData,
    m_BlendDirectData: { data: { m_ChildBlendEventIDArray, m_NormalizedBlendValues } },
    m_ClipID: reader.readUInt32(),
    m_Duration: reader.readFloat32(),
    m_CycleOffset: reader.readFloat32(),
    m_Mirror: readBool$1(reader)
  };
  reader.align();
  return node;
}
function readStateConstant(reader) {
  const state = {
    m_TransitionConstantArray: readOffsetPtrs(reader, "m_TransitionConstantArray", readTransitionConstant),
    m_BlendTreeConstantIndexArray: readInts$1(reader, OWNER, "m_BlendTreeConstantIndexArray"),
    m_BlendTreeConstantArray: readOffsetPtrs(reader, "m_BlendTreeConstantArray", (r2) => ({
      m_NodeArray: readOffsetPtrs(r2, "m_NodeArray", readBlendTreeNodeConstant)
    })),
    m_NameID: reader.readUInt32(),
    m_PathID: reader.readUInt32(),
    m_FullPathID: reader.readUInt32(),
    m_TagID: reader.readUInt32(),
    m_SpeedParamID: reader.readUInt32(),
    m_MirrorParamID: reader.readUInt32(),
    m_CycleOffsetParamID: reader.readUInt32(),
    m_TimeParamID: reader.readUInt32(),
    m_Speed: reader.readFloat32(),
    m_CycleOffset: reader.readFloat32(),
    m_IKOnFeet: readBool$1(reader),
    m_WriteDefaultValues: readBool$1(reader),
    m_Loop: readBool$1(reader),
    m_Mirror: readBool$1(reader)
  };
  reader.align();
  return state;
}
function readSelectorStateConstant(reader) {
  const state = {
    m_TransitionConstantArray: readOffsetPtrs(reader, "m_TransitionConstantArray", (r2) => ({
      m_Destination: r2.readUInt32(),
      m_ConditionConstantArray: readConditions(r2)
    })),
    m_FullPathID: reader.readUInt32(),
    m_IsEntry: readBool$1(reader)
  };
  reader.align();
  return state;
}
function readStateMachineConstant(reader, version) {
  const machine = {
    m_StateConstantArray: readOffsetPtrs(reader, "m_StateConstantArray", readStateConstant),
    m_AnyStateTransitionConstantArray: readOffsetPtrs(reader, "m_AnyStateTransitionConstantArray", readTransitionConstant),
    m_SelectorStateConstantArray: readOffsetPtrs(reader, "m_SelectorStateConstantArray", readSelectorStateConstant),
    m_DefaultState: reader.readUInt32(),
    m_SynchronizedLayerCount: reader.readUInt32()
  };
  if (atLeast(version, 6e3, 4)) {
    machine.m_EvaluateTransitionsOnStart = readBool$1(reader);
    reader.align();
  }
  return machine;
}
function readValueArray(reader, version) {
  const values = {
    m_PositionValues: readArray$4(reader, OWNER, "m_PositionValues", readFloat3),
    m_QuaternionValues: readArray$4(reader, OWNER, "m_QuaternionValues", readFloat4),
    m_ScaleValues: readArray$4(reader, OWNER, "m_ScaleValues", readFloat3),
    m_FloatValues: readFloats(reader, OWNER, "m_FloatValues"),
    m_IntValues: readInts$1(reader, OWNER, "m_IntValues"),
    m_BoolValues: readArray$4(reader, OWNER, "m_BoolValues", readBool$1)
  };
  reader.align();
  if (atLeast(version, 6e3, 2)) {
    values.m_EntityIdValues = atLeast(version, 6e3, 5) ? readArray$4(reader, OWNER, "m_EntityIdValues", (r2) => r2.readUInt64()) : readInts$1(reader, OWNER, "m_EntityIdValues");
  }
  return values;
}
function readVector2$2(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32() };
}
function readAnimatorOverrideController(reader) {
  animationLayoutVersion(reader, "AnimatorOverrideController");
  const out = readNamedObject(reader);
  assumingLayout(reader, "AnimatorOverrideController", () => {
    out.m_Controller = readPPtr(reader);
    out.m_Clips = readArray$4(reader, "AnimatorOverrideController", "m_Clips", (r2) => ({
      m_OriginalClip: readPPtr(r2),
      m_OverrideClip: readPPtr(r2)
    }));
    endOfObject(reader, "AnimatorOverrideController");
  });
  return out;
}
function readAssetBundle(reader) {
  const { version } = reader;
  const unknown = version.every((part) => part === 0);
  if (unknown && reader.format < SerializedFileFormatVersion.RefactoredClassId) {
    throw refuse$2(reader, "before format 16 the bytes do not decide an AssetBundle's layout");
  }
  if (!unknown && !atLeast(version, 3, 4)) {
    throw refuse$2(reader, "no known AssetBundle layout before 3.4");
  }
  const out = readNamedObject(reader);
  out.m_PreloadTable = readArray$2(reader, "m_PreloadTable", readPPtr);
  out.m_Container = readArray$2(reader, "m_Container", (r2) => [
    readStringField(r2, "AssetBundle", "m_Container path"),
    readAssetInfo(r2)
  ]);
  out.m_MainAsset = readAssetInfo(reader);
  if (unknown)
    readUnversionedTail(reader, out);
  else
    readTail$1(reader, version, out);
  if (reader.remaining !== 0) {
    throw new CorruptError(`AssetBundle ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function readTail$1(reader, version, out) {
  if (!atLeast(version, 5, 0)) {
    out.m_ScriptCompatibility = readArray$2(reader, "m_ScriptCompatibility", (r2) => ({
      className: readStringField(r2, "AssetBundle", "m_ScriptCompatibility className"),
      nameSpace: readStringField(r2, "AssetBundle", "m_ScriptCompatibility nameSpace"),
      assemblyName: readStringField(r2, "AssetBundle", "m_ScriptCompatibility assemblyName"),
      hash: r2.readUInt32()
    }));
    if (atLeast(version, 3, 5)) {
      out.m_ClassCompatibility = readArray$2(reader, "m_ClassCompatibility", readClassVersion);
    }
    if (atLeast(version, 4, 2))
      out.m_RuntimeCompatibility = reader.readUInt32();
    return;
  }
  if (atLeast(version, 5, 4) && !atLeast(version, 5, 5)) {
    out.m_ClassVersionMap = readArray$2(reader, "m_ClassVersionMap", readIntPair);
  }
  readV5Fields(reader, out);
  if (atLeast(version, 2017, 3))
    readV2017_3Fields(reader, out);
  else if (atLeast(version, 2017, 1))
    out.m_PathFlags = reader.readInt32();
}
function readUnversionedTail(reader, out) {
  readV5Fields(reader, out);
  const left = reader.remaining;
  if (left === 0)
    return;
  if (left === 4) {
    out.m_PathFlags = reader.readInt32();
    return;
  }
  if (left >= 12) {
    try {
      readV2017_3Fields(reader, out);
      if (reader.remaining === 0)
        return;
    } catch (error) {
      if (!(error instanceof CorruptError))
        throw error;
    }
  }
  throw refuse$2(reader, `the ${left} bytes after m_IsStreamedSceneAssetBundle fit none of the layouts of format 16 and later (5.5, 2017.1, 2017.3)`);
}
function readV5Fields(reader, out) {
  out.m_RuntimeCompatibility = reader.readUInt32();
  out.m_AssetBundleName = readStringField(reader, "AssetBundle", "m_AssetBundleName");
  out.m_Dependencies = readArray$2(reader, "m_Dependencies", (r2) => readStringField(r2, "AssetBundle", "m_Dependencies name"));
  out.m_IsStreamedSceneAssetBundle = reader.readUInt8() !== 0;
  reader.align();
}
function readV2017_3Fields(reader, out) {
  out.m_ExplicitDataLayout = reader.readInt32();
  out.m_PathFlags = reader.readInt32();
  out.m_SceneHashes = readArray$2(reader, "m_SceneHashes", (r2) => [
    readStringField(r2, "AssetBundle", "m_SceneHashes path"),
    readStringField(r2, "AssetBundle", "m_SceneHashes hash")
  ]);
}
function refuse$2(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
function readAssetInfo(reader) {
  return {
    preloadIndex: reader.readInt32(),
    preloadSize: reader.readInt32(),
    asset: readPPtr(reader)
  };
}
function readArray$2(reader, what, element) {
  const count2 = readCount(reader, `AssetBundle ${reader.pathId} ${what}`);
  const out = [];
  for (let i = 0; i < count2; i++)
    out.push(element(reader));
  return out;
}
function readClassVersion(reader) {
  return [reader.readInt32(), reader.readUInt32()];
}
function readIntPair(reader) {
  return [reader.readInt32(), reader.readInt32()];
}
var UNITY_2019 = [2019, 4, 0, 0];
function readMaterial(reader) {
  const version = layoutVersion(reader);
  if (reader.platform === BuildTarget.NoTarget && atLeast(version, 2022, 1)) {
    throw new UnsupportedError("build target", "NoTarget", `object ${reader.pathId}: an editor file's Material holds editor-only fields from 2022.1`);
  }
  const out = readNamedObject(reader);
  out.m_Shader = readPPtr(reader);
  if (reader.version.every((part) => part === 0)) {
    try {
      readFields$1(reader, version, out);
    } catch (error) {
      if (!(error instanceof CorruptError))
        throw error;
      throw refuse$1(reader, `the object does not fit 2019's Material layout, the only one formats 18 to 21 allow (${error.message})`);
    }
  } else {
    readFields$1(reader, version, out);
  }
  return out;
}
function readFields$1(reader, version, out) {
  if (atLeast(version, 2021, 2, 18)) {
    out.m_ValidKeywords = readStrings(reader, "m_ValidKeywords");
    out.m_InvalidKeywords = readStrings(reader, "m_InvalidKeywords");
  } else if (atLeast(version, 5, 0)) {
    out.m_ShaderKeywords = readStringField(reader, "Material", "m_ShaderKeywords");
  } else if (atLeast(version, 4, 1)) {
    out.m_ShaderKeywords = readStrings(reader, "m_ShaderKeywords");
  }
  if (atLeast(version, 5, 0))
    out.m_LightmapFlags = reader.readUInt32();
  if (atLeast(version, 5, 6)) {
    out.m_EnableInstancingVariants = reader.readUInt8() !== 0;
    if (atLeast(version, 5, 6, 2))
      out.m_DoubleSidedGI = reader.readUInt8() !== 0;
    reader.align();
  }
  if (atLeast(version, 4, 3))
    out.m_CustomRenderQueue = reader.readInt32();
  if (atLeast(version, 5, 1)) {
    out.stringTagMap = readArray$1(reader, "stringTagMap", (r2) => [
      readStringField(r2, "Material", "stringTagMap tag"),
      readStringField(r2, "Material", "stringTagMap value")
    ]);
  }
  if (atLeast(version, 5, 6)) {
    out.disabledShaderPasses = readStrings(reader, "disabledShaderPasses");
  }
  out.m_SavedProperties = readPropertySheet(reader, version);
  if (atLeast(version, 2020, 1)) {
    out.m_BuildTextureStacks = readArray$1(reader, "m_BuildTextureStacks", (r2) => ({
      groupName: readStringField(r2, "Material", "m_BuildTextureStacks groupName"),
      itemName: readStringField(r2, "Material", "m_BuildTextureStacks itemName")
    }));
  }
  if (reader.remaining !== 0) {
    throw new CorruptError(`Material ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
}
function layoutVersion(reader) {
  const { version, format } = reader;
  if (version.every((part) => part === 0)) {
    if (format >= SerializedFileFormatVersion.RefactorShareableTypeTreeData && format <= SerializedFileFormatVersion.StoresTypeDependencies) {
      return UNITY_2019;
    }
    throw refuse$1(reader, `a Material's layout depends on the Unity version, which this format ${format} file does not record, and its bytes cannot decide it`);
  }
  if (!atLeast(version, 3, 4))
    throw refuse$1(reader, "no known Material layout before Unity 3.4");
  return version;
}
function readPropertySheet(reader, version) {
  const out = {};
  out.m_TexEnvs = readArray$1(reader, "m_TexEnvs", (r2) => [
    readName$1(r2, "m_TexEnvs"),
    { m_Texture: readPPtr(r2), m_Scale: readVector2$1(r2), m_Offset: readVector2$1(r2) }
  ]);
  if (atLeast(version, 2021, 1)) {
    out.m_Ints = readArray$1(reader, "m_Ints", (r2) => [
      readName$1(r2, "m_Ints"),
      r2.readInt32()
    ]);
  }
  out.m_Floats = readArray$1(reader, "m_Floats", (r2) => [
    readName$1(r2, "m_Floats"),
    r2.readFloat32()
  ]);
  out.m_Colors = readArray$1(reader, "m_Colors", (r2) => [
    readName$1(r2, "m_Colors"),
    { r: r2.readFloat32(), g: r2.readFloat32(), b: r2.readFloat32(), a: r2.readFloat32() }
  ]);
  return out;
}
function readName$1(reader, what) {
  return readStringField(reader, "Material", `${what} name`);
}
function readVector2$1(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32() };
}
function readStrings(reader, what) {
  return readArray$1(reader, what, (r2) => readStringField(r2, "Material", `${what} element`));
}
function readArray$1(reader, what, element) {
  const count2 = readCount(reader, `Material ${reader.pathId} ${what}`);
  const out = [];
  for (let i = 0; i < count2; i++)
    out.push(element(reader));
  return out;
}
function refuse$1(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
function readMeshFilter(reader) {
  animationLayoutVersion(reader, "MeshFilter");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "MeshFilter", () => {
    out.m_GameObject = readPPtr(reader);
    out.m_Mesh = readPPtr(reader);
    endOfObject(reader, "MeshFilter");
  });
  return out;
}
function readMeshRenderer(reader) {
  const version = animationLayoutVersion(reader, "MeshRenderer");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "MeshRenderer", () => {
    readRendererFields(reader, version, out, "MeshRenderer");
    out.m_AdditionalVertexStreams = readPPtr(reader);
    if (atLeast(version, 2020, 1))
      out.m_EnlightenVertexStream = readPPtr(reader);
    endOfObject(reader, "MeshRenderer");
  });
  return out;
}
function readSkinnedMeshRenderer(reader) {
  const owner = "SkinnedMeshRenderer";
  const version = animationLayoutVersion(reader, owner);
  const out = readEditorExtension(reader);
  assumingLayout(reader, owner, () => {
    readRendererFields(reader, version, out, owner);
    out.m_Quality = reader.readInt32();
    out.m_UpdateWhenOffscreen = readBool$1(reader);
    out.m_SkinnedMotionVectors = readBool$1(reader);
    reader.align();
    out.m_Mesh = readPPtr(reader);
    out.m_Bones = readArray$4(reader, owner, "m_Bones", readPPtr);
    out.m_BlendShapeWeights = readFloats(reader, owner, "m_BlendShapeWeights");
    out.m_RootBone = readPPtr(reader);
    out.m_AABB = { m_Center: readFloat3(reader), m_Extent: readFloat3(reader) };
    out.m_DirtyAABB = readBool$1(reader);
    reader.align();
    endOfObject(reader, owner);
  });
  return out;
}
function readRendererFields(reader, version, out, owner) {
  out.m_GameObject = readPPtr(reader);
  out.m_Enabled = readBool$1(reader);
  out.m_CastShadows = reader.readUInt8();
  out.m_ReceiveShadows = reader.readUInt8();
  out.m_DynamicOccludee = reader.readUInt8();
  if (atLeast(version, 2021, 1))
    out.m_StaticShadowCaster = reader.readUInt8();
  out.m_MotionVectors = reader.readUInt8();
  out.m_LightProbeUsage = reader.readUInt8();
  out.m_ReflectionProbeUsage = reader.readUInt8();
  if (atLeast(version, 2019, 3))
    out.m_RayTracingMode = reader.readUInt8();
  if (atLeast(version, 2020, 1))
    out.m_RayTraceProcedural = reader.readUInt8();
  if (atLeast(version, 2023, 2)) {
    out.m_RayTracingAccelStructBuildFlagsOverride = reader.readUInt8();
    out.m_RayTracingAccelStructBuildFlags = reader.readUInt8();
  }
  if (atLeast(version, 2023, 3))
    out.m_SmallMeshCulling = reader.readUInt8();
  reader.align();
  if (atLeast(version, 6e3, 2)) {
    out.m_ForceMeshLod = reader.readInt16();
    reader.align();
    out.m_MeshLodSelectionBias = reader.readFloat32();
  }
  out.m_RenderingLayerMask = reader.readUInt32();
  out.m_RendererPriority = reader.readInt32();
  out.m_LightmapIndex = reader.readUInt16();
  out.m_LightmapIndexDynamic = reader.readUInt16();
  out.m_LightmapTilingOffset = readVector4(reader);
  out.m_LightmapTilingOffsetDynamic = readVector4(reader);
  out.m_Materials = readArray$4(reader, owner, "m_Materials", readPPtr);
  out.m_StaticBatchInfo = {
    firstSubMesh: reader.readUInt16(),
    subMeshCount: reader.readUInt16()
  };
  out.m_StaticBatchRoot = readPPtr(reader);
  out.m_ProbeAnchor = readPPtr(reader);
  out.m_LightProbeVolumeOverride = readPPtr(reader);
  out.m_SortingLayerID = reader.readInt32();
  out.m_SortingLayer = reader.readInt16();
  out.m_SortingOrder = reader.readInt16();
  if (atLeast(version, 6e3, 3))
    out.m_MaskInteraction = reader.readInt32();
}
function readSpriteAtlas(reader) {
  const version = layoutVersion$2(reader, "SpriteAtlas", 2017, 1);
  const out = readNamedObject(reader);
  assumingLayout(reader, "SpriteAtlas", () => readAtlasFields(reader, version, out));
  return out;
}
function readAtlasFields(reader, version, out) {
  if (!atLeast(version, 6e3, 6)) {
    out.m_PackedSprites = readArray$4(reader, "SpriteAtlas", "m_PackedSprites", readPPtr);
    out.m_PackedSpriteNamesToIndex = readArray$4(reader, "SpriteAtlas", "m_PackedSpriteNamesToIndex", (r2) => readStringField(r2, "SpriteAtlas", "m_PackedSpriteNamesToIndex name"));
  }
  out.m_RenderDataMap = readArray$4(reader, "SpriteAtlas", "m_RenderDataMap", (r2) => [
    [readGUID(r2), r2.readInt64()],
    readSpriteAtlasData(r2, version)
  ]);
  out.m_Tag = readStringField(reader, "SpriteAtlas", "m_Tag");
  out.m_IsVariant = reader.readUInt8() !== 0;
  reader.align();
  if (atLeast(version, 6e3, 5))
    out.m_Guid = readGUID(reader);
  endOfObject(reader, "SpriteAtlas");
}
function readSpriteAtlasData(reader, version) {
  const out = {
    texture: readPPtr(reader),
    alphaTexture: readPPtr(reader),
    textureRect: readRectf$1(reader),
    textureRectOffset: readVector2$3(reader)
  };
  if (atLeast(version, 2017, 1, 2) || isPatchFrom(reader, 2017, 1, 1, 1)) {
    out.atlasRectOffset = readVector2$3(reader);
  }
  out.uvTransform = readVector4(reader);
  out.downscaleMultiplier = reader.readFloat32();
  out.settingsRaw = reader.readUInt32();
  if (atLeast(version, 2020, 2)) {
    out.secondaryTextures = readSecondaryTextures(reader, "SpriteAtlas");
    reader.align();
  }
  if (atLeast(version, 6e3, 6))
    out["*spriteInstanceData"] = readInstanceData(reader, version);
  return out;
}
function readInstanceData(reader, version) {
  const owner = "SpriteAtlas";
  const out = {
    spriteName: readStringField(reader, owner, "spriteName"),
    rect: readRectf$1(reader),
    border: readVector4(reader),
    pivot: readVector2$3(reader),
    pixelsToUnits: reader.readFloat32(),
    m_IndexFormat: reader.readInt32(),
    m_SubMeshes: readArray$4(reader, owner, "m_SubMeshes", (r2) => readSubMesh(r2, version))
  };
  const indexBytes = readCount(reader, `${owner} ${reader.pathId} m_IndexBuffer byte`);
  out.m_IndexBuffer = reader.readBytes(indexBytes);
  reader.align();
  out.m_VertexData = readVertexData(reader, version, owner);
  out.m_Bindpose = readArray$4(reader, owner, "m_Bindpose", readMatrix$1);
  out.m_BlendShapes = readBlendShapeData(reader, version, owner);
  out.spriteBones = readArray$4(reader, owner, "spriteBones", (r2) => readBone(r2, version, owner, "spriteBones"));
  out.physicsShape = readArray$4(reader, owner, "physicsShape", (r2) => readArray$4(r2, owner, "physicsShape outline", readVector2$3));
  return out;
}
function readTextAsset(reader) {
  const { version } = reader;
  const stripped = version.every((part) => part === 0);
  if (stripped ? reader.format < 7 : !atLeast(version, 3, 4)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: no known TextAsset layout before Unity 3.4`);
  }
  const base = readNamedObject(reader);
  const scriptBytes = readCount(reader, `TextAsset ${reader.pathId} m_Script byte`);
  const m_Script = reader.readBytes(scriptBytes);
  reader.align();
  const out = { ...base, m_Script };
  const hasPathName = stripped ? reader.remaining > 0 : !atLeast(version, 2017, 1);
  if (hasPathName)
    out.m_PathName = readStringField(reader, "TextAsset", "m_PathName");
  if (reader.remaining !== 0) {
    throw new CorruptError(`TextAsset ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function textAssetString(textAsset) {
  const bytes = textAsset.m_Script;
  return new BinaryReader(bytes).readString(bytes.length);
}
function readTransform(reader) {
  animationLayoutVersion(reader, "Transform");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "Transform", () => {
    readTransformFields(reader, "Transform", out);
    endOfObject(reader, "Transform");
  });
  return out;
}
function readTransformFields(reader, owner, out) {
  out.m_GameObject = readPPtr(reader);
  out.m_LocalRotation = readFloat4(reader);
  out.m_LocalPosition = readFloat3(reader);
  out.m_LocalScale = readFloat3(reader);
  out.m_Children = readArray$4(reader, owner, "m_Children", readPPtr);
  out.m_Father = readPPtr(reader);
}
function readRectTransform(reader) {
  animationLayoutVersion(reader, "RectTransform");
  const out = readEditorExtension(reader);
  assumingLayout(reader, "RectTransform", () => {
    readTransformFields(reader, "RectTransform", out);
    out.m_AnchorMin = readVector2(reader);
    out.m_AnchorMax = readVector2(reader);
    out.m_AnchoredPosition = readVector2(reader);
    out.m_SizeDelta = readVector2(reader);
    out.m_Pivot = readVector2(reader);
    endOfObject(reader, "RectTransform");
  });
  return out;
}
function readVector2(reader) {
  return { x: reader.readFloat32(), y: reader.readFloat32() };
}
function readFont(reader) {
  const { version } = reader;
  const stripped = version.every((part) => part === 0);
  if (stripped && reader.format < SerializedFileFormatVersion.RefactoredClassId) {
    throw refuse(reader, "below format 16 a Font's layout depends on the Unity version");
  }
  if (!stripped && !atLeast(version, 3, 4)) {
    throw refuse(reader, "no known Font layout before Unity 3.4");
  }
  const base = readNamedObject(reader);
  if (stripped)
    return readUnversioned(reader, base);
  const out = atLeast(version, 5, 5) ? readFields(reader, base) : readOld(reader, base);
  if (atLeast(version, 2018, 1))
    readTail(reader, out, 2);
  else if (atLeast(version, 5, 5))
    readTail(reader, out, reader.remaining === 1 ? 1 : 0);
  checkEnd(reader);
  return out;
}
function readUnversioned(reader, base) {
  const v2019 = reader.format >= SerializedFileFormatVersion.RefactorShareableTypeTreeData;
  let out;
  try {
    out = readFields(reader, base);
  } catch (error) {
    if (!(error instanceof CorruptError))
      throw error;
    throw refuse(reader, `the object does not fit the Font layout of format ${reader.format}, which every layout from 5.5 on shares up to m_FontRenderingMode (${error.message})`);
  }
  const left = reader.remaining;
  if (v2019 ? left !== 2 : left > 2) {
    const layouts = v2019 ? "2018.1's, the only one format 18 and later allow" : "5.5, 5.6.5, 2018.1";
    throw refuse(reader, `the ${left} bytes after m_FontRenderingMode fit none of the layouts of format ${reader.format} (${layouts})`);
  }
  readTail(reader, out, left);
  return out;
}
function checkEnd(reader) {
  if (reader.remaining !== 0) {
    throw new CorruptError(`Font ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
}
function readFields(reader, base) {
  const out = { ...base };
  out.m_LineSpacing = reader.readFloat32();
  out.m_DefaultMaterial = readPPtr(reader);
  out.m_FontSize = reader.readFloat32();
  out.m_Texture = readPPtr(reader);
  out.m_AsciiStartOffset = reader.readInt32();
  out.m_Tracking = reader.readFloat32();
  out.m_CharacterSpacing = reader.readInt32();
  out.m_CharacterPadding = reader.readInt32();
  out.m_ConvertCase = reader.readInt32();
  out.m_CharacterRects = readArray(reader, "m_CharacterRects", (r2) => readCharacterInfo(r2, true, true));
  out.m_KerningValues = readArray(reader, "m_KerningValues", readKerningPair);
  out.m_PixelScale = reader.readFloat32();
  out.m_FontData = readFontData(reader);
  out.m_Ascent = reader.readFloat32();
  out.m_Descent = reader.readFloat32();
  out.m_DefaultStyle = reader.readUInt32();
  out.m_FontNames = readFontNames(reader);
  out.m_FallbackFonts = readArray(reader, "m_FallbackFonts", readPPtr);
  out.m_FontRenderingMode = reader.readInt32();
  return out;
}
function readTail(reader, out, count2) {
  if (count2 >= 1)
    out.m_UseLegacyBoundsCalculation = reader.readUInt8() !== 0;
  if (count2 >= 2)
    out.m_ShouldRoundAdvanceValue = reader.readUInt8() !== 0;
}
function readOld(reader, base) {
  const { version } = reader;
  const v4 = atLeast(version, 4, 0);
  const v5_3 = atLeast(version, 5, 3);
  const out = { ...base };
  out.m_AsciiStartOffset = reader.readInt32();
  if (!v4) {
    out.m_FontCountX = reader.readInt32();
    out.m_FontCountY = reader.readInt32();
  }
  if (v5_3)
    out.m_Tracking = reader.readFloat32();
  else
    out.m_Kerning = reader.readFloat32();
  out.m_LineSpacing = reader.readFloat32();
  if (v4) {
    out.m_CharacterSpacing = reader.readInt32();
    out.m_CharacterPadding = reader.readInt32();
  } else {
    out.m_PerCharacterKerning = readArray(reader, "m_PerCharacterKerning", (r2) => [
      r2.readInt32(),
      r2.readFloat32()
    ]);
  }
  out.m_ConvertCase = reader.readInt32();
  out.m_DefaultMaterial = readPPtr(reader);
  out.m_CharacterRects = readArray(reader, "m_CharacterRects", (r2) => readCharacterInfo(r2, v5_3, v4));
  out.m_Texture = readPPtr(reader);
  out.m_KerningValues = readArray(reader, "m_KerningValues", readKerningPair);
  if (v4) {
    out.m_PixelScale = reader.readFloat32();
  } else {
    out.m_GridFont = reader.readUInt8() !== 0;
    reader.align();
  }
  out.m_FontData = readFontData(reader);
  out.m_FontSize = reader.readFloat32();
  out.m_Ascent = reader.readFloat32();
  if (atLeast(version, 5, 4))
    out.m_Descent = reader.readFloat32();
  out.m_DefaultStyle = reader.readUInt32();
  out.m_FontNames = readFontNames(reader);
  if (v4) {
    out.m_FallbackFonts = readArray(reader, "m_FallbackFonts", readPPtr);
    out.m_FontRenderingMode = reader.readInt32();
  }
  return out;
}
function readCharacterInfo(reader, advance, flipped) {
  const index = reader.readUInt32();
  const uv = readRectf(reader);
  const vert = readRectf(reader);
  const last = reader.readFloat32();
  const out = advance ? { index, uv, vert, advance: last } : { index, uv, vert, width: last };
  if (flipped) {
    out.flipped = reader.readUInt8() !== 0;
    reader.align();
  }
  return out;
}
function readRectf(reader) {
  return {
    x: reader.readFloat32(),
    y: reader.readFloat32(),
    width: reader.readFloat32(),
    height: reader.readFloat32()
  };
}
function readKerningPair(reader) {
  return [[reader.readUInt16(), reader.readUInt16()], reader.readFloat32()];
}
function readFontData(reader) {
  const data = reader.readBytes(readCount(reader, `Font ${reader.pathId} m_FontData byte`));
  reader.align();
  return data;
}
function readFontNames(reader) {
  return readArray(reader, "m_FontNames", (r2) => readStringField(r2, "Font", "m_FontNames entry"));
}
function readArray(reader, what, element) {
  const count2 = readCount(reader, `Font ${reader.pathId} ${what}`);
  const out = [];
  for (let i = 0; i < count2; i++)
    out.push(element(reader));
  return out;
}
function refuse(reader, why) {
  const hint = `object ${reader.pathId}: ${why}`;
  return new UnsupportedError("Unity version", reader.unityVersion, hint);
}
function readMovieTexture(reader) {
  const { version } = reader;
  const stripped = version.every((part) => part === 0);
  if (!stripped && !atLeast(version, 3, 4)) {
    throw new UnsupportedError("Unity version", reader.unityVersion, `object ${reader.pathId}: no known MovieTexture layout before Unity 3.4`);
  }
  const out = readTexture$1(reader);
  if (!atLeast(version, 2019, 3)) {
    out.m_Loop = reader.readUInt8() !== 0;
    reader.align();
    out.m_AudioClip = readPPtr(reader);
    out.m_MovieData = reader.readBytes(readCount(reader, `MovieTexture ${reader.pathId} m_MovieData byte`));
    reader.align();
    if (atLeast(version, 3, 5))
      out.m_ColorSpace = reader.readInt32();
  }
  if (reader.remaining !== 0) {
    throw new CorruptError(`MovieTexture ${reader.pathId} ends at ${reader.position} of its ${reader.byteSize} bytes`);
  }
  return out;
}
function toAssetBundleFields(data) {
  return defined({
    ...namedObject(data),
    preloadTable: data.m_PreloadTable,
    container: data.m_Container,
    mainAsset: data.m_MainAsset,
    scriptCompatibility: data.m_ScriptCompatibility,
    classCompatibility: data.m_ClassCompatibility,
    classVersionMap: data.m_ClassVersionMap,
    runtimeCompatibility: data.m_RuntimeCompatibility,
    assetBundleName: data.m_AssetBundleName,
    dependencies: data.m_Dependencies,
    isStreamedSceneAssetBundle: data.m_IsStreamedSceneAssetBundle,
    explicitDataLayout: data.m_ExplicitDataLayout,
    pathFlags: data.m_PathFlags,
    sceneHashes: data.m_SceneHashes
  });
}
function toTextAssetFields(data) {
  let text;
  const out = {
    ...namedObject(data),
    bytes: data.m_Script,
    get text() {
      text ?? (text = textAssetString(data));
      return text;
    }
  };
  if (data.m_PathName !== void 0)
    out.pathName = data.m_PathName;
  return out;
}
var MONO_BEHAVIOUR_HEADER = /* @__PURE__ */ new Set([
  "m_ObjectHideFlags",
  "m_ExtensionPtr",
  "m_PrefabParentObject",
  "m_CorrespondingSourceObject",
  "m_PrefabInternal",
  "m_PrefabInstance",
  "m_PrefabAsset",
  "m_GameObject",
  "m_Enabled",
  "m_EditorHideFlags",
  "m_Script",
  "m_Name",
  "m_EditorClassIdentifier"
]);
function toMonoBehaviourFields(data, reader) {
  const out = defined({
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    enabled: data.m_Enabled !== 0,
    editorHideFlags: data.m_EditorHideFlags,
    script: data.m_Script,
    name: data.m_Name,
    editorClassIdentifier: data.m_EditorClassIdentifier
  });
  if (typeTreeOf(reader)) {
    const entries = Object.entries(data).filter(([key]) => !MONO_BEHAVIOUR_HEADER.has(key));
    out.fields = Object.fromEntries(entries);
  }
  return out;
}
function toMonoScriptFields(data) {
  return defined({
    ...namedObject(data),
    executionOrder: data.m_ExecutionOrder,
    propertiesHash: data.m_PropertiesHash,
    className: data.m_ClassName,
    namespace: data.m_Namespace,
    assemblyName: data.m_AssemblyName,
    isEditorScript: data.m_IsEditorScript
  });
}
function toMaterialFields(data) {
  const sheet = data.m_SavedProperties;
  return defined({
    ...namedObject(data),
    shader: data.m_Shader,
    shaderKeywords: data.m_ShaderKeywords,
    validKeywords: data.m_ValidKeywords,
    invalidKeywords: data.m_InvalidKeywords,
    lightmapFlags: data.m_LightmapFlags,
    enableInstancingVariants: data.m_EnableInstancingVariants,
    doubleSidedGI: data.m_DoubleSidedGI,
    customRenderQueue: data.m_CustomRenderQueue,
    stringTagMap: data.stringTagMap,
    disabledShaderPasses: data.disabledShaderPasses,
    savedProperties: defined({
      texEnvs: sheet.m_TexEnvs.map(([name, env]) => [
        name,
        { texture: env.m_Texture, scale: env.m_Scale, offset: env.m_Offset }
      ]),
      ints: sheet.m_Ints,
      floats: sheet.m_Floats,
      colors: sheet.m_Colors
    }),
    buildTextureStacks: data.m_BuildTextureStacks
  });
}
function toShaderFields(data) {
  return defined({
    ...namedObject(data),
    parsedForm: serializedShader(data.m_ParsedForm),
    platforms: data.platforms,
    offsets: data.offsets,
    compressedLengths: data.compressedLengths,
    decompressedLengths: data.decompressedLengths,
    compressedBlob: data.compressedBlob,
    stageCounts: data.stageCounts,
    dependencies: data.m_Dependencies,
    nonModifiableTextures: data.m_NonModifiableTextures,
    shaderIsBaked: data.m_ShaderIsBaked,
    assetGUID: data.m_AssetGUID,
    assetLocalIdentifierInFile: data.m_AssetLocalIdentifierInFile
  });
}
function toTexture2DFields(data) {
  return defined({
    ...texture(data),
    width: data.m_Width,
    height: data.m_Height,
    completeImageSize: data.m_CompleteImageSize,
    mipsStripped: data.m_MipsStripped,
    format: data.m_TextureFormat,
    mipMap: data.m_MipMap,
    mipCount: data.m_MipCount,
    isReadable: data.m_IsReadable,
    isPreProcessed: data.m_IsPreProcessed,
    ignoreMasterTextureLimit: data.m_IgnoreMasterTextureLimit,
    ignoreMipmapLimit: data.m_IgnoreMipmapLimit,
    mipmapLimitGroupName: data.m_MipmapLimitGroupName,
    readAllowed: data.m_ReadAllowed,
    streamingMipmaps: data.m_StreamingMipmaps,
    streamingMipmapsPriority: data.m_StreamingMipmapsPriority,
    imageCount: data.m_ImageCount,
    textureDimension: data.m_TextureDimension,
    textureSettings: textureSettings(data.m_TextureSettings),
    lightmapFormat: data.m_LightmapFormat,
    colorSpace: data.m_ColorSpace,
    platformBlob: data.m_PlatformBlob,
    streamData: data.m_StreamData,
    imageData: data.imageData,
    platform: data.platform
  });
}
function toCubemapFields(data) {
  return { ...toTexture2DFields(data), sourceTextures: data.m_SourceTextures };
}
function toTexture3DFields(data) {
  return defined({
    ...texture(data),
    colorSpace: data.m_ColorSpace,
    format: data.m_Format,
    width: data.m_Width,
    height: data.m_Height,
    depth: data.m_Depth,
    mipCount: data.m_MipCount,
    dataSize: data.m_DataSize,
    textureSettings: textureSettings(data.m_TextureSettings),
    usageMode: data.m_UsageMode,
    isReadable: data.m_IsReadable,
    streamData: data.m_StreamData,
    imageData: data.imageData,
    platform: data.platform
  });
}
function toTexture2DArrayFields(data) {
  return defined({
    ...toTexture3DFields(data),
    mipsStripped: data.m_MipsStripped,
    ignoreMipmapLimit: data.m_IgnoreMipmapLimit,
    mipmapLimitGroupName: data.m_MipmapLimitGroupName
  });
}
function toSpriteFields(data) {
  return defined({
    ...namedObject(data),
    rect: data.m_Rect,
    offset: data.m_Offset,
    border: data.m_Border,
    pixelsToUnits: data.m_PixelsToUnits,
    pivot: data.m_Pivot,
    extrude: data.m_Extrude,
    isPolygon: data.m_IsPolygon,
    renderDataKey: data.m_RenderDataKey,
    atlasTags: data.m_AtlasTags,
    spriteAtlas: data.m_SpriteAtlas,
    renderData: spriteRenderData(data.m_RD),
    physicsShape: data.m_PhysicsShape,
    bones: data.m_Bones,
    scriptableObjects: data.m_ScriptableObjects
  });
}
function toSpriteAtlasFields(data) {
  return defined({
    ...namedObject(data),
    packedSprites: data.m_PackedSprites,
    packedSpriteNamesToIndex: data.m_PackedSpriteNamesToIndex,
    renderDataMap: data.m_RenderDataMap.map(([key, entry]) => [key, spriteAtlasData(entry)]),
    tag: data.m_Tag,
    isVariant: data.m_IsVariant,
    guid: data.m_Guid
  });
}
function toAudioClipFields(data) {
  return defined({
    ...namedObject(data),
    format: data.m_Format,
    type: data.m_Type,
    is3D: data.m_3D,
    useHardware: data.m_UseHardware,
    stream: data.m_Stream,
    size: data.m_Size,
    offset: data.m_Offset,
    loadType: data.m_LoadType,
    channels: data.m_Channels,
    frequency: data.m_Frequency,
    bitsPerSample: data.m_BitsPerSample,
    length: data.m_Length,
    isTrackerFormat: data.m_IsTrackerFormat,
    ambisonic: data.m_Ambisonic,
    subsoundIndex: data.m_SubsoundIndex,
    preloadAudioData: data.m_PreloadAudioData,
    loadInBackground: data.m_LoadInBackground,
    legacy3D: data.m_Legacy3D,
    resource: data.m_Resource && streamedResource(data.m_Resource),
    compressionFormat: data.m_CompressionFormat,
    audioData: data.audioData
  });
}
function toVideoClipFields(data) {
  return defined({
    ...namedObject(data),
    originalPath: data.m_OriginalPath,
    proxyWidth: data.m_ProxyWidth,
    proxyHeight: data.m_ProxyHeight,
    width: data.Width,
    height: data.Height,
    pixelAspectRatioNum: data.m_PixelAspecRatioNum,
    pixelAspectRatioDen: data.m_PixelAspecRatioDen,
    frameRate: data.m_FrameRate,
    frameCount: data.m_FrameCount,
    format: data.m_Format,
    audioChannelCount: data.m_AudioChannelCount,
    audioSampleRate: data.m_AudioSampleRate,
    audioLanguage: data.m_AudioLanguage,
    videoShaders: data.m_VideoShaders,
    externalResources: streamedResource(data.m_ExternalResources),
    hasSplitAlpha: data.m_HasSplitAlpha,
    sRGB: data.m_sRGB,
    videoData: data.videoData
  });
}
function toFontFields(data) {
  return defined({
    ...namedObject(data),
    asciiStartOffset: data.m_AsciiStartOffset,
    fontCountX: data.m_FontCountX,
    fontCountY: data.m_FontCountY,
    kerning: data.m_Kerning,
    tracking: data.m_Tracking,
    lineSpacing: data.m_LineSpacing,
    perCharacterKerning: data.m_PerCharacterKerning,
    characterSpacing: data.m_CharacterSpacing,
    characterPadding: data.m_CharacterPadding,
    convertCase: data.m_ConvertCase,
    defaultMaterial: data.m_DefaultMaterial,
    characterRects: data.m_CharacterRects,
    texture: data.m_Texture,
    kerningValues: data.m_KerningValues,
    gridFont: data.m_GridFont,
    pixelScale: data.m_PixelScale,
    fontData: data.m_FontData,
    fontSize: data.m_FontSize,
    ascent: data.m_Ascent,
    descent: data.m_Descent,
    defaultStyle: data.m_DefaultStyle,
    fontNames: data.m_FontNames,
    fallbackFonts: data.m_FallbackFonts,
    fontRenderingMode: data.m_FontRenderingMode,
    useLegacyBoundsCalculation: data.m_UseLegacyBoundsCalculation,
    shouldRoundAdvanceValue: data.m_ShouldRoundAdvanceValue
  });
}
function toMovieTextureFields(data) {
  return defined({
    ...texture(data),
    loop: data.m_Loop,
    audioClip: data.m_AudioClip,
    movieData: data.m_MovieData,
    colorSpace: data.m_ColorSpace
  });
}
function toMeshFields(data) {
  return defined({
    ...namedObject(data),
    subMeshes: data.m_SubMeshes.map(subMesh),
    shapes: data.m_Shapes,
    bindPose: data.m_BindPose,
    boneNameHashes: data.m_BoneNameHashes,
    rootBoneNameHash: data.m_RootBoneNameHash,
    bonesAABB: data.m_BonesAABB.map((box) => ({ min: box.m_Min, max: box.m_Max })),
    variableBoneCountWeights: { data: data.m_VariableBoneCountWeights.m_Data },
    meshCompression: data.m_MeshCompression,
    isReadable: data.m_IsReadable,
    keepVertices: data.m_KeepVertices,
    keepIndices: data.m_KeepIndices,
    indexFormat: data.m_IndexFormat,
    indexBuffer: data.m_IndexBuffer,
    vertexData: vertexData(data.m_VertexData),
    compressedMesh: compressedMesh(data.m_CompressedMesh),
    localAABB: aabb(data.m_LocalAABB),
    meshUsageFlags: data.m_MeshUsageFlags,
    cookingOptions: data.m_CookingOptions,
    preBakeConvexCollisionMesh: data.m_PreBakeConvexCollisionMesh,
    preBakeTriangleCollisionMesh: data.m_PreBakeTriangleCollisionMesh,
    bakedConvexCollisionMesh: data.m_BakedConvexCollisionMesh,
    bakedTriangleCollisionMesh: data.m_BakedTriangleCollisionMesh,
    "meshMetrics[0]": data["m_MeshMetrics[0]"],
    "meshMetrics[1]": data["m_MeshMetrics[1]"],
    streamData: data.m_StreamData,
    meshLodInfo: data.m_MeshLodInfo && meshLodInfo(data.m_MeshLodInfo),
    vertexCount: data.vertexCount,
    vertices: data.vertices,
    normals: data.normals,
    tangents: data.tangents,
    colors: data.colors,
    uv: data.uv,
    skin: data.skin,
    indices: data.indices
  });
}
function toAnimatorFields(data) {
  return defined({
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    enabled: data.m_Enabled !== 0,
    avatar: data.m_Avatar,
    controller: data.m_Controller,
    cullingMode: data.m_CullingMode,
    updateMode: data.m_UpdateMode,
    applyRootMotion: data.m_ApplyRootMotion,
    linearVelocityBlending: data.m_LinearVelocityBlending,
    stabilizeFeet: data.m_StabilizeFeet,
    animatePhysics: data.m_AnimatePhysics,
    hasTransformHierarchy: data.m_HasTransformHierarchy,
    allowConstantClipSamplingOptimization: data.m_AllowConstantClipSamplingOptimization,
    // The reader sets exactly one of the two names.
    keepAnimatorStateOnDisable: data.m_KeepAnimatorStateOnDisable ?? data.m_KeepAnimatorControllerStateOnDisable,
    writeDefaultValuesOnDisable: data.m_WriteDefaultValuesOnDisable
  });
}
function toAnimationFields(data) {
  return defined({
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    enabled: data.m_Enabled !== 0,
    clip: data.m_Animation,
    clips: data.m_Animations,
    wrapMode: data.m_WrapMode,
    playAutomatically: data.m_PlayAutomatically,
    animatePhysics: data.m_AnimatePhysics,
    updateMode: data.m_UpdateMode,
    cullingType: data.m_CullingType
  });
}
function toAnimatorControllerFields(data) {
  return defined({
    ...namedObject(data),
    evaluateTransitionsOnStart: data.m_EvaluateTransitionsOnStart,
    controllerSize: data.m_ControllerSize,
    controller: controllerConstant(data.m_Controller),
    tos: data.m_TOS,
    animationClips: data.m_AnimationClips,
    stateMachineBehaviourVectorDescription: stateMachineBehaviourVectorDescription(data.m_StateMachineBehaviourVectorDescription),
    stateMachineBehaviours: data.m_StateMachineBehaviours,
    multiThreadedStateMachine: data.m_MultiThreadedStateMachine
  });
}
function toAnimatorOverrideControllerFields(data) {
  return defined({
    ...namedObject(data),
    controller: data.m_Controller,
    clips: data.m_Clips.map((clip) => ({
      originalClip: clip.m_OriginalClip,
      overrideClip: clip.m_OverrideClip
    }))
  });
}
function toAvatarFields(data) {
  return defined({
    ...namedObject(data),
    avatarSize: data.m_AvatarSize,
    avatar: avatarConstant(data.m_Avatar),
    tos: data.m_TOS,
    humanDescription: humanDescription(data.m_HumanDescription)
  });
}
function valueConstant(data) {
  return {
    id: data.m_ID,
    type: data.m_Type,
    index: data.m_Index
  };
}
function valueArrayConstant(data) {
  return {
    valueArray: data.m_ValueArray.map(valueConstant)
  };
}
function skeletonMaskElement(data) {
  return {
    pathHash: data.m_PathHash,
    weight: data.m_Weight
  };
}
function skeletonMask(data) {
  return {
    data: data.m_Data.map(skeletonMaskElement)
  };
}
function layerConstant(data) {
  return {
    stateMachineIndex: data.m_StateMachineIndex,
    stateMachineSynchronizedLayerIndex: data.m_StateMachineSynchronizedLayerIndex,
    bodyMask: data.m_BodyMask,
    skeletonMask: { data: skeletonMask(data.m_SkeletonMask.data) },
    binding: data.m_Binding,
    layerBlendingMode: data["(int&)m_LayerBlendingMode"],
    defaultWeight: data.m_DefaultWeight,
    ikPass: data.m_IKPass,
    syncedLayerAffectsTiming: data.m_SyncedLayerAffectsTiming
  };
}
function conditionConstant(data) {
  return {
    conditionMode: data.m_ConditionMode,
    eventID: data.m_EventID,
    eventThreshold: data.m_EventThreshold,
    exitTime: data.m_ExitTime
  };
}
function transitionConstant(data) {
  return {
    conditionConstantArray: data.m_ConditionConstantArray.map((p) => ({
      data: conditionConstant(p.data)
    })),
    destinationState: data.m_DestinationState,
    fullPathID: data.m_FullPathID,
    id: data.m_ID,
    userID: data.m_UserID,
    transitionDuration: data.m_TransitionDuration,
    transitionOffset: data.m_TransitionOffset,
    exitTime: data.m_ExitTime,
    hasExitTime: data.m_HasExitTime,
    hasFixedDuration: data.m_HasFixedDuration,
    interruptionSource: data.m_InterruptionSource,
    orderedInterruption: data.m_OrderedInterruption,
    canTransitionToSelf: data.m_CanTransitionToSelf
  };
}
function motionNeighborList(data) {
  return {
    neighborArray: data.m_NeighborArray
  };
}
function blend2dDataConstant(data) {
  return {
    childPositionArray: data.m_ChildPositionArray,
    childMagnitudeArray: data.m_ChildMagnitudeArray,
    childPairVectorArray: data.m_ChildPairVectorArray,
    childPairAvgMagInvArray: data.m_ChildPairAvgMagInvArray,
    childNeighborListArray: data.m_ChildNeighborListArray.map(motionNeighborList)
  };
}
function blend1dDataConstant(data) {
  return {
    childThresholdArray: data.m_ChildThresholdArray
  };
}
function blendDirectDataConstant(data) {
  return {
    childBlendEventIDArray: data.m_ChildBlendEventIDArray,
    normalizedBlendValues: data.m_NormalizedBlendValues
  };
}
function blendTreeNodeConstant(data) {
  return {
    blendType: data.m_BlendType,
    blendEventID: data.m_BlendEventID,
    blendEventYID: data.m_BlendEventYID,
    childIndices: data.m_ChildIndices,
    blend1dData: { data: blend1dDataConstant(data.m_Blend1dData.data) },
    blend2dData: { data: blend2dDataConstant(data.m_Blend2dData.data) },
    blendDirectData: { data: blendDirectDataConstant(data.m_BlendDirectData.data) },
    clipID: data.m_ClipID,
    duration: data.m_Duration,
    cycleOffset: data.m_CycleOffset,
    mirror: data.m_Mirror
  };
}
function blendTreeConstant(data) {
  return {
    nodeArray: data.m_NodeArray.map((p) => ({ data: blendTreeNodeConstant(p.data) }))
  };
}
function stateConstant(data) {
  return {
    transitionConstantArray: data.m_TransitionConstantArray.map((p) => ({
      data: transitionConstant(p.data)
    })),
    blendTreeConstantIndexArray: data.m_BlendTreeConstantIndexArray,
    blendTreeConstantArray: data.m_BlendTreeConstantArray.map((p) => ({
      data: blendTreeConstant(p.data)
    })),
    nameID: data.m_NameID,
    pathID: data.m_PathID,
    fullPathID: data.m_FullPathID,
    tagID: data.m_TagID,
    speedParamID: data.m_SpeedParamID,
    mirrorParamID: data.m_MirrorParamID,
    cycleOffsetParamID: data.m_CycleOffsetParamID,
    timeParamID: data.m_TimeParamID,
    speed: data.m_Speed,
    cycleOffset: data.m_CycleOffset,
    ikOnFeet: data.m_IKOnFeet,
    writeDefaultValues: data.m_WriteDefaultValues,
    loop: data.m_Loop,
    mirror: data.m_Mirror
  };
}
function selectorTransitionConstant(data) {
  return {
    destination: data.m_Destination,
    conditionConstantArray: data.m_ConditionConstantArray.map((p) => ({
      data: conditionConstant(p.data)
    }))
  };
}
function selectorStateConstant(data) {
  return {
    transitionConstantArray: data.m_TransitionConstantArray.map((p) => ({
      data: selectorTransitionConstant(p.data)
    })),
    fullPathID: data.m_FullPathID,
    isEntry: data.m_IsEntry
  };
}
function stateMachineConstant(data) {
  return defined({
    stateConstantArray: data.m_StateConstantArray.map((p) => ({ data: stateConstant(p.data) })),
    anyStateTransitionConstantArray: data.m_AnyStateTransitionConstantArray.map((p) => ({
      data: transitionConstant(p.data)
    })),
    selectorStateConstantArray: data.m_SelectorStateConstantArray.map((p) => ({
      data: selectorStateConstant(p.data)
    })),
    defaultState: data.m_DefaultState,
    synchronizedLayerCount: data.m_SynchronizedLayerCount,
    evaluateTransitionsOnStart: data.m_EvaluateTransitionsOnStart
  });
}
function valueArray(data) {
  return defined({
    positionValues: data.m_PositionValues,
    quaternionValues: data.m_QuaternionValues,
    scaleValues: data.m_ScaleValues,
    floatValues: data.m_FloatValues,
    intValues: data.m_IntValues,
    boolValues: data.m_BoolValues,
    entityIdValues: data.m_EntityIdValues
  });
}
function controllerConstant(data) {
  return {
    layerArray: data.m_LayerArray.map((p) => ({ data: layerConstant(p.data) })),
    stateMachineArray: data.m_StateMachineArray.map((p) => ({
      data: stateMachineConstant(p.data)
    })),
    values: { data: valueArrayConstant(data.m_Values.data) },
    defaultValues: { data: valueArray(data.m_DefaultValues.data) }
  };
}
function stateKey(data) {
  return {
    stateID: data.m_StateID,
    layerIndex: data.m_LayerIndex
  };
}
function stateRange(data) {
  return {
    startIndex: data.m_StartIndex,
    count: data.m_Count
  };
}
function stateMachineBehaviourVectorDescription(data) {
  return {
    stateMachineBehaviourRanges: data.m_StateMachineBehaviourRanges.map(([key, range]) => [
      stateKey(key),
      stateRange(range)
    ]),
    stateMachineBehaviourIndices: data.m_StateMachineBehaviourIndices
  };
}
function skeletonNode(data) {
  return {
    parentId: data.m_ParentId,
    axesId: data.m_AxesId
  };
}
function limit(data) {
  return {
    min: data.m_Min,
    max: data.m_Max
  };
}
function axes(data) {
  return {
    preQ: data.m_PreQ,
    postQ: data.m_PostQ,
    sgn: data.m_Sgn,
    limit: limit(data.m_Limit),
    length: data.m_Length,
    type: data.m_Type
  };
}
function skeleton(data) {
  return {
    node: data.m_Node.map(skeletonNode),
    id: data.m_ID,
    axesArray: data.m_AxesArray.map(axes)
  };
}
function skeletonPose(data) {
  return {
    x: data.m_X
  };
}
function hand(data) {
  return {
    handBoneIndex: data.m_HandBoneIndex
  };
}
function human(data) {
  return {
    rootX: data.m_RootX,
    skeleton: { data: skeleton(data.m_Skeleton.data) },
    skeletonPose: { data: skeletonPose(data.m_SkeletonPose.data) },
    leftHand: { data: hand(data.m_LeftHand.data) },
    rightHand: { data: hand(data.m_RightHand.data) },
    humanBoneIndex: data.m_HumanBoneIndex,
    humanBoneMass: data.m_HumanBoneMass,
    scale: data.m_Scale,
    armTwist: data.m_ArmTwist,
    foreArmTwist: data.m_ForeArmTwist,
    upperLegTwist: data.m_UpperLegTwist,
    legTwist: data.m_LegTwist,
    armStretch: data.m_ArmStretch,
    legStretch: data.m_LegStretch,
    feetSpacing: data.m_FeetSpacing,
    hasLeftHand: data.m_HasLeftHand,
    hasRightHand: data.m_HasRightHand,
    hasTDoF: data.m_HasTDoF
  };
}
function avatarConstant(data) {
  return {
    avatarSkeleton: { data: skeleton(data.m_AvatarSkeleton.data) },
    avatarSkeletonPose: { data: skeletonPose(data.m_AvatarSkeletonPose.data) },
    defaultPose: { data: skeletonPose(data.m_DefaultPose.data) },
    skeletonNameIDArray: data.m_SkeletonNameIDArray,
    human: { data: human(data.m_Human.data) },
    humanSkeletonIndexArray: data.m_HumanSkeletonIndexArray,
    humanSkeletonReverseIndexArray: data.m_HumanSkeletonReverseIndexArray,
    rootMotionBoneIndex: data.m_RootMotionBoneIndex,
    rootMotionBoneX: data.m_RootMotionBoneX,
    rootMotionSkeleton: { data: skeleton(data.m_RootMotionSkeleton.data) },
    rootMotionSkeletonPose: { data: skeletonPose(data.m_RootMotionSkeletonPose.data) },
    rootMotionSkeletonIndexArray: data.m_RootMotionSkeletonIndexArray
  };
}
function skeletonBoneLimit(data) {
  return {
    min: data.m_Min,
    max: data.m_Max,
    value: data.m_Value,
    length: data.m_Length,
    modified: data.m_Modified
  };
}
function humanBone(data) {
  return {
    boneName: data.m_BoneName,
    humanName: data.m_HumanName,
    limit: skeletonBoneLimit(data.m_Limit)
  };
}
function skeletonBone(data) {
  return {
    name: data.m_Name,
    parentName: data.m_ParentName,
    position: data.m_Position,
    rotation: data.m_Rotation,
    scale: data.m_Scale
  };
}
function humanDescription(data) {
  return {
    human: data.m_Human.map(humanBone),
    skeleton: data.m_Skeleton.map(skeletonBone),
    armTwist: data.m_ArmTwist,
    foreArmTwist: data.m_ForeArmTwist,
    upperLegTwist: data.m_UpperLegTwist,
    legTwist: data.m_LegTwist,
    armStretch: data.m_ArmStretch,
    legStretch: data.m_LegStretch,
    feetSpacing: data.m_FeetSpacing,
    globalScale: data.m_GlobalScale,
    rootMotionBoneName: data.m_RootMotionBoneName,
    hasTranslationDoF: data.m_HasTranslationDoF,
    hasExtraRoot: data.m_HasExtraRoot,
    skeletonHasParents: data.m_SkeletonHasParents
  };
}
function toAnimationClipFields(data) {
  const vector3Curve = (c) => ({
    curve: animationCurve(c.curve),
    path: c.path
  });
  return defined({
    ...namedObject(data),
    legacy: data.m_Legacy,
    compressed: data.m_Compressed,
    useHighQualityCurve: data.m_UseHighQualityCurve,
    rotationCurves: data.m_RotationCurves.map((c) => ({
      curve: animationCurve(c.curve),
      path: c.path
    })),
    compressedRotationCurves: data.m_CompressedRotationCurves.map((c) => ({
      path: c.m_Path,
      times: packedInts(c.m_Times),
      values: { numItems: c.m_Values.m_NumItems, data: c.m_Values.m_Data },
      slopes: packedFloats(c.m_Slopes),
      preInfinity: c.m_PreInfinity,
      postInfinity: c.m_PostInfinity
    })),
    eulerCurves: data.m_EulerCurves.map(vector3Curve),
    positionCurves: data.m_PositionCurves.map(vector3Curve),
    scaleCurves: data.m_ScaleCurves.map(vector3Curve),
    floatCurves: data.m_FloatCurves.map((c) => defined({ ...c, curve: animationCurve(c.curve) })),
    pptrCurves: data.m_PPtrCurves,
    sampleRate: data.m_SampleRate,
    wrapMode: data.m_WrapMode,
    bounds: aabb(data.m_Bounds),
    muscleClipSize: data.m_MuscleClipSize,
    muscleClip: clipMuscleConstant(data.m_MuscleClip),
    clipBindingConstant: data.m_ClipBindingConstant,
    hasGenericRootTransform: data.m_HasGenericRootTransform,
    hasMotionFloatCurves: data.m_HasMotionFloatCurves,
    events: data.m_Events
  });
}
function animationCurve(curve) {
  return {
    curve: curve.m_Curve,
    preInfinity: curve.m_PreInfinity,
    postInfinity: curve.m_PostInfinity,
    rotationOrder: curve.m_RotationOrder
  };
}
function handPose(pose) {
  return {
    grabX: pose.m_GrabX,
    doFArray: pose.m_DoFArray,
    override: pose.m_Override,
    closeOpen: pose.m_CloseOpen,
    inOut: pose.m_InOut,
    grab: pose.m_Grab
  };
}
function humanPose(pose) {
  return {
    rootX: pose.m_RootX,
    lookAtPosition: pose.m_LookAtPosition,
    lookAtWeight: pose.m_LookAtWeight,
    goalArray: pose.m_GoalArray.map((goal) => ({
      x: goal.m_X,
      weightT: goal.m_WeightT,
      weightR: goal.m_WeightR,
      hintT: goal.m_HintT,
      hintWeightT: goal.m_HintWeightT
    })),
    leftHandPose: handPose(pose.m_LeftHandPose),
    rightHandPose: handPose(pose.m_RightHandPose),
    doFArray: pose.m_DoFArray,
    tDoFArray: pose.m_TDoFArray
  };
}
function clipMuscleConstant(clip) {
  const { m_StreamedClip, m_DenseClip, m_ConstantClip } = clip.m_Clip.data;
  return {
    deltaPose: humanPose(clip.m_DeltaPose),
    startX: clip.m_StartX,
    stopX: clip.m_StopX,
    leftFootStartX: clip.m_LeftFootStartX,
    rightFootStartX: clip.m_RightFootStartX,
    averageSpeed: clip.m_AverageSpeed,
    clip: {
      data: {
        streamedClip: m_StreamedClip,
        denseClip: {
          frameCount: m_DenseClip.m_FrameCount,
          curveCount: m_DenseClip.m_CurveCount,
          sampleRate: m_DenseClip.m_SampleRate,
          beginTime: m_DenseClip.m_BeginTime,
          sampleArray: m_DenseClip.m_SampleArray
        },
        constantClip: m_ConstantClip
      }
    },
    startTime: clip.m_StartTime,
    stopTime: clip.m_StopTime,
    orientationOffsetY: clip.m_OrientationOffsetY,
    level: clip.m_Level,
    cycleOffset: clip.m_CycleOffset,
    averageAngularSpeed: clip.m_AverageAngularSpeed,
    indexArray: clip.m_IndexArray,
    valueArrayDelta: clip.m_ValueArrayDelta.map((d) => ({ start: d.m_Start, stop: d.m_Stop })),
    valueArrayReferencePose: clip.m_ValueArrayReferencePose,
    mirror: clip.m_Mirror,
    loopTime: clip.m_LoopTime,
    loopBlend: clip.m_LoopBlend,
    loopBlendOrientation: clip.m_LoopBlendOrientation,
    loopBlendPositionY: clip.m_LoopBlendPositionY,
    loopBlendPositionXZ: clip.m_LoopBlendPositionXZ,
    startAtOrigin: clip.m_StartAtOrigin,
    keepOriginalOrientation: clip.m_KeepOriginalOrientation,
    keepOriginalPositionY: clip.m_KeepOriginalPositionY,
    keepOriginalPositionXZ: clip.m_KeepOriginalPositionXZ,
    heightFromFeet: clip.m_HeightFromFeet
  };
}
function toGameObjectFields(data) {
  return defined({
    ...editorExtension(data),
    component: data.m_Component,
    layer: data.m_Layer,
    name: data.m_Name,
    tag: data.m_Tag,
    isActive: data.m_IsActive
  });
}
function toTransformFields(data) {
  return defined({
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    localRotation: data.m_LocalRotation,
    localPosition: data.m_LocalPosition,
    localScale: data.m_LocalScale,
    children: data.m_Children,
    father: data.m_Father
  });
}
function toRectTransformFields(data) {
  return defined({
    ...toTransformFields(data),
    anchorMin: data.m_AnchorMin,
    anchorMax: data.m_AnchorMax,
    anchoredPosition: data.m_AnchoredPosition,
    sizeDelta: data.m_SizeDelta,
    pivot: data.m_Pivot
  });
}
function toMeshFilterFields(data) {
  return defined({
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    mesh: data.m_Mesh
  });
}
function toMeshRendererFields(data) {
  return defined({
    ...rendererFields(data),
    additionalVertexStreams: data.m_AdditionalVertexStreams,
    enlightenVertexStream: data.m_EnlightenVertexStream
  });
}
function toSkinnedMeshRendererFields(data) {
  return defined({
    ...rendererFields(data),
    quality: data.m_Quality,
    updateWhenOffscreen: data.m_UpdateWhenOffscreen,
    skinnedMotionVectors: data.m_SkinnedMotionVectors,
    mesh: data.m_Mesh,
    bones: data.m_Bones,
    blendShapeWeights: data.m_BlendShapeWeights,
    rootBone: data.m_RootBone,
    aabb: { center: data.m_AABB.m_Center, extent: data.m_AABB.m_Extent },
    dirtyAABB: data.m_DirtyAABB
  });
}
function rendererFields(data) {
  return {
    ...editorExtension(data),
    gameObject: data.m_GameObject,
    enabled: data.m_Enabled,
    castShadows: data.m_CastShadows,
    receiveShadows: data.m_ReceiveShadows,
    dynamicOccludee: data.m_DynamicOccludee,
    staticShadowCaster: data.m_StaticShadowCaster,
    motionVectors: data.m_MotionVectors,
    lightProbeUsage: data.m_LightProbeUsage,
    reflectionProbeUsage: data.m_ReflectionProbeUsage,
    rayTracingMode: data.m_RayTracingMode,
    rayTraceProcedural: data.m_RayTraceProcedural,
    rayTracingAccelStructBuildFlagsOverride: data.m_RayTracingAccelStructBuildFlagsOverride,
    rayTracingAccelStructBuildFlags: data.m_RayTracingAccelStructBuildFlags,
    smallMeshCulling: data.m_SmallMeshCulling,
    forceMeshLod: data.m_ForceMeshLod,
    meshLodSelectionBias: data.m_MeshLodSelectionBias,
    renderingLayerMask: data.m_RenderingLayerMask,
    rendererPriority: data.m_RendererPriority,
    lightmapIndex: data.m_LightmapIndex,
    lightmapIndexDynamic: data.m_LightmapIndexDynamic,
    lightmapTilingOffset: data.m_LightmapTilingOffset,
    lightmapTilingOffsetDynamic: data.m_LightmapTilingOffsetDynamic,
    materials: data.m_Materials,
    staticBatchInfo: data.m_StaticBatchInfo,
    staticBatchRoot: data.m_StaticBatchRoot,
    probeAnchor: data.m_ProbeAnchor,
    lightProbeVolumeOverride: data.m_LightProbeVolumeOverride,
    sortingLayerID: data.m_SortingLayerID,
    sortingLayer: data.m_SortingLayer,
    sortingOrder: data.m_SortingOrder,
    maskInteraction: data.m_MaskInteraction
  };
}
function defined(fields) {
  for (const key of Object.keys(fields)) {
    if (fields[key] === void 0)
      delete fields[key];
  }
  return fields;
}
function editorExtension(data) {
  return {
    objectHideFlags: data.m_ObjectHideFlags,
    extensionPtr: data.m_ExtensionPtr,
    prefabParentObject: data.m_PrefabParentObject,
    correspondingSourceObject: data.m_CorrespondingSourceObject,
    prefabInternal: data.m_PrefabInternal,
    prefabInstance: data.m_PrefabInstance,
    prefabAsset: data.m_PrefabAsset
  };
}
function namedObject(data) {
  return defined({ ...editorExtension(data), name: data.m_Name });
}
function texture(data) {
  return defined({
    ...namedObject(data),
    forcedFallbackFormat: data.m_ForcedFallbackFormat,
    downscaleFallback: data.m_DownscaleFallback,
    isAlphaChannelOptional: data.m_IsAlphaChannelOptional
  });
}
function textureSettings(settings) {
  return defined({
    filterMode: settings.m_FilterMode,
    aniso: settings.m_Aniso,
    mipBias: settings.m_MipBias,
    wrapMode: settings.m_WrapMode,
    wrapU: settings.m_WrapU,
    wrapV: settings.m_WrapV,
    wrapW: settings.m_WrapW
  });
}
function streamedResource(resource) {
  return { source: resource.m_Source, offset: resource.m_Offset, size: resource.m_Size };
}
function aabb(box) {
  return { center: box.m_Center, extent: box.m_Extent };
}
function subMesh(mesh) {
  return { ...mesh, localAABB: aabb(mesh.localAABB) };
}
function vertexData(data) {
  return defined({
    currentChannels: data.m_CurrentChannels,
    vertexCount: data.m_VertexCount,
    channels: data.m_Channels,
    data: data.m_DataSize
  });
}
function packedFloats(vector) {
  return {
    numItems: vector.m_NumItems,
    range: vector.m_Range,
    start: vector.m_Start,
    data: vector.m_Data,
    bitSize: vector.m_BitSize
  };
}
function packedInts(vector) {
  return { numItems: vector.m_NumItems, data: vector.m_Data, bitSize: vector.m_BitSize };
}
function compressedMesh(mesh) {
  return {
    vertices: packedFloats(mesh.m_Vertices),
    uv: packedFloats(mesh.m_UV),
    normals: packedFloats(mesh.m_Normals),
    tangents: packedFloats(mesh.m_Tangents),
    weights: packedInts(mesh.m_Weights),
    normalSigns: packedInts(mesh.m_NormalSigns),
    tangentSigns: packedInts(mesh.m_TangentSigns),
    floatColors: packedFloats(mesh.m_FloatColors),
    boneIndices: packedInts(mesh.m_BoneIndices),
    triangles: packedInts(mesh.m_Triangles),
    uvInfo: mesh.m_UVInfo
  };
}
function meshLodInfo(info) {
  const curve = info.m_LodSelectionCurve;
  return {
    lodSelectionCurve: { lodSlope: curve.m_LodSlope, lodBias: curve.m_LodBias },
    numLevels: info.m_NumLevels,
    subMeshes: info.m_SubMeshes.map((subMesh2) => ({
      levels: subMesh2.m_Levels.map((level) => ({
        indexStart: level.m_IndexStart,
        indexCount: level.m_IndexCount
      }))
    }))
  };
}
function spriteRenderData(rd) {
  return defined({
    texture: rd.texture,
    alphaTexture: rd.alphaTexture,
    secondaryTextures: rd.secondaryTextures,
    subMeshes: rd.m_SubMeshes?.map(subMesh),
    indexBuffer: rd.m_IndexBuffer,
    vertexData: rd.m_VertexData && vertexData(rd.m_VertexData),
    vertices: rd.vertices,
    indices: rd.indices,
    bindpose: rd.m_Bindpose,
    sourceSkin: rd.m_SourceSkin,
    blendShapes: rd.m_BlendShapes,
    textureRect: rd.textureRect,
    textureRectOffset: rd.textureRectOffset,
    atlasRectOffset: rd.atlasRectOffset,
    settingsRaw: rd.settingsRaw,
    uvTransform: rd.uvTransform,
    downscaleMultiplier: rd.downscaleMultiplier
  });
}
function spriteAtlasData(entry) {
  const { "*spriteInstanceData": instance, ...rest } = entry;
  return defined({ ...rest, spriteInstanceData: instance && spriteInstanceData(instance) });
}
function spriteInstanceData(data) {
  return {
    spriteName: data.spriteName,
    rect: data.rect,
    border: data.border,
    pivot: data.pivot,
    pixelsToUnits: data.pixelsToUnits,
    indexFormat: data.m_IndexFormat,
    subMeshes: data.m_SubMeshes.map(subMesh),
    indexBuffer: data.m_IndexBuffer,
    vertexData: vertexData(data.m_VertexData),
    bindpose: data.m_Bindpose,
    blendShapes: data.m_BlendShapes,
    spriteBones: data.spriteBones,
    physicsShape: data.physicsShape
  };
}
function serializedShader(shader) {
  return defined({
    propInfo: { props: shader.m_PropInfo.m_Props.map(serializedProperty) },
    subShaders: shader.m_SubShaders.map((sub) => ({
      passes: sub.m_Passes.map(serializedPass),
      tags: sub.m_Tags,
      lod: sub.m_LOD
    })),
    keywordNames: shader.m_KeywordNames,
    keywordFlags: shader.m_KeywordFlags,
    name: shader.m_Name,
    customEditorName: shader.m_CustomEditorName,
    fallbackName: shader.m_FallbackName,
    dependencies: shader.m_Dependencies,
    customEditorForRenderPipelines: shader.m_CustomEditorForRenderPipelines,
    disableNoSubshadersMessage: shader.m_DisableNoSubshadersMessage
  });
}
function serializedProperty(prop) {
  return {
    name: prop.m_Name,
    description: prop.m_Description,
    attributes: prop.m_Attributes,
    type: prop.m_Type,
    flags: prop.m_Flags,
    "defValue[0]": prop["m_DefValue[0]"],
    "defValue[1]": prop["m_DefValue[1]"],
    "defValue[2]": prop["m_DefValue[2]"],
    "defValue[3]": prop["m_DefValue[3]"],
    defTexture: {
      defaultName: prop.m_DefTexture.m_DefaultName,
      texDim: prop.m_DefTexture.m_TexDim
    }
  };
}
function serializedPass(pass) {
  return defined({
    editorDataHash: pass.m_EditorDataHash,
    platforms: pass.m_Platforms,
    localKeywordMask: pass.m_LocalKeywordMask,
    globalKeywordMask: pass.m_GlobalKeywordMask,
    nameIndices: pass.m_NameIndices,
    type: pass.m_Type,
    state: shaderState(pass.m_State),
    programMask: pass.m_ProgramMask,
    progVertex: serializedProgram(pass.progVertex),
    progFragment: serializedProgram(pass.progFragment),
    progGeometry: serializedProgram(pass.progGeometry),
    progHull: serializedProgram(pass.progHull),
    progDomain: serializedProgram(pass.progDomain),
    progRayTracing: pass.progRayTracing && serializedProgram(pass.progRayTracing),
    hasInstancingVariant: pass.m_HasInstancingVariant,
    hasProceduralInstancingVariant: pass.m_HasProceduralInstancingVariant,
    useName: pass.m_UseName,
    name: pass.m_Name,
    textureName: pass.m_TextureName,
    tags: pass.m_Tags,
    serializedKeywordStateMask: pass.m_SerializedKeywordStateMask
  });
}
function shaderState(state) {
  const renames = { m_Name: "name", m_Tags: "tags", m_LOD: "lod" };
  return Object.fromEntries(Object.entries(state).map(([key, value]) => [renames[key] ?? key, value]));
}
function serializedProgram(program) {
  return defined({
    subPrograms: program.m_SubPrograms.map(subProgram),
    playerSubPrograms: program.m_PlayerSubPrograms?.map((variants) => variants.map((p) => ({
      blobIndex: p.m_BlobIndex,
      keywordIndices: p.m_KeywordIndices,
      shaderRequirements: p.m_ShaderRequirements,
      gpuProgramType: p.m_GpuProgramType
    }))),
    parameterBlobIndices: program.m_ParameterBlobIndices,
    commonParameters: program.m_CommonParameters && programParameters(program.m_CommonParameters),
    serializedKeywordStateMask: program.m_SerializedKeywordStateMask
  });
}
function subProgram(sub) {
  const inline = sub.m_VectorParams ? programParameters(sub) : {};
  return defined({
    blobIndex: sub.m_BlobIndex,
    channels: { channels: sub.m_Channels.m_Channels, sourceMap: sub.m_Channels.m_SourceMap },
    globalKeywordIndices: sub.m_GlobalKeywordIndices,
    localKeywordIndices: sub.m_LocalKeywordIndices,
    keywordIndices: sub.m_KeywordIndices,
    shaderHardwareTier: sub.m_ShaderHardwareTier,
    gpuProgramType: sub.m_GpuProgramType,
    ...inline,
    parameters: sub.m_Parameters && programParameters(sub.m_Parameters),
    shaderRequirements: sub.m_ShaderRequirements
  });
}
function programParameters(params) {
  return defined({
    vectorParams: params.m_VectorParams.map(vectorParameter),
    matrixParams: params.m_MatrixParams.map(matrixParameter),
    textureParams: params.m_TextureParams.map((t2) => defined({
      nameIndex: t2.m_NameIndex,
      index: t2.m_Index,
      samplerIndex: t2.m_SamplerIndex,
      binding: t2.m_Binding && binding(t2.m_Binding),
      samplerBinding: t2.m_SamplerBinding && binding(t2.m_SamplerBinding),
      multiSampled: t2.m_MultiSampled,
      dim: t2.m_Dim
    })),
    bufferParams: params.m_BufferParams.map(bufferBinding),
    constantBuffers: params.m_ConstantBuffers.map((cb) => defined({
      nameIndex: cb.m_NameIndex,
      matrixParams: cb.m_MatrixParams.map(matrixParameter),
      vectorParams: cb.m_VectorParams.map(vectorParameter),
      structParams: cb.m_StructParams.map((sp) => defined({
        nameIndex: sp.m_NameIndex,
        index: sp.m_Index,
        offsetInConstantBuffer: sp.m_OffsetInConstantBuffer,
        arraySize: sp.m_ArraySize,
        structSize: sp.m_StructSize,
        vectorMembers: sp.m_VectorMembers.map(vectorParameter),
        matrixMembers: sp.m_MatrixMembers.map(matrixParameter)
      })),
      size: cb.m_Size,
      isPartialCB: cb.m_IsPartialCB
    })),
    constantBufferBindings: params.m_ConstantBufferBindings.map(bufferBinding),
    uavParams: params.m_UAVParams.map((u) => defined({
      nameIndex: u.m_NameIndex,
      index: u.m_Index,
      originalIndex: u.m_OriginalIndex,
      binding: u.m_Binding && binding(u.m_Binding),
      originalBinding: u.m_OriginalBinding && binding(u.m_OriginalBinding)
    })),
    samplers: params.m_Samplers.map((s) => defined({
      sampler: s.sampler,
      bindPoint: s.bindPoint,
      binding: s.m_Binding && binding(s.m_Binding)
    }))
  });
}
function vectorParameter(v) {
  return defined({
    nameIndex: v.m_NameIndex,
    index: v.m_Index,
    offsetInConstantBuffer: v.m_OffsetInConstantBuffer,
    arraySize: v.m_ArraySize,
    type: v.m_Type,
    dim: v.m_Dim
  });
}
function matrixParameter(m) {
  return defined({
    nameIndex: m.m_NameIndex,
    index: m.m_Index,
    offsetInConstantBuffer: m.m_OffsetInConstantBuffer,
    arraySize: m.m_ArraySize,
    type: m.m_Type,
    rowCount: m.m_RowCount
  });
}
function bufferBinding(b) {
  return defined({
    nameIndex: b.m_NameIndex,
    index: b.m_Index,
    binding: b.m_Binding && binding(b.m_Binding),
    arraySize: b.m_ArraySize,
    resourceType: b.m_ResourceType
  });
}
function binding(b) {
  return { encodedData: b.m_EncodedData, slot: b.m_Slot };
}
var CLASS_READERS = {
  Texture2D: readTexture2DData,
  Cubemap: (reader, resources) => withImageData(readCubemap(reader), reader, resources),
  Texture2DArray: (reader, resources) => withImageData(readTexture2DArray(reader), reader, resources),
  Texture3D: (reader, resources) => withImageData(readTexture3D(reader), reader, resources),
  AssetBundle: readAssetBundle,
  TextAsset: readTextAsset,
  MonoScript: readMonoScript,
  MonoBehaviour: readMonoBehaviourData,
  Material: readMaterial,
  Shader: readShader,
  AudioClip: readAudioClipData,
  Font: readFont,
  VideoClip: readVideoClipData,
  MovieTexture: readMovieTexture,
  Sprite: readSprite,
  SpriteAtlas: readSpriteAtlas,
  Mesh: readMeshData,
  Avatar: readAvatar,
  AnimatorController: readAnimatorController,
  Animator: readAnimator,
  Animation: readAnimation,
  AnimatorOverrideController: readAnimatorOverrideController,
  AnimationClip: readAnimationClip,
  GameObject: readGameObject,
  Transform: readTransform,
  RectTransform: readRectTransform,
  MeshFilter: readMeshFilter,
  MeshRenderer: readMeshRenderer,
  SkinnedMeshRenderer: readSkinnedMeshRenderer
};
var READERS_BY_ID = new Map(Object.keys(CLASS_READERS).map((name) => [
  ClassID[name],
  [name, CLASS_READERS[name]]
]));
function classReaderName(classId) {
  return READERS_BY_ID.get(classId)?.[0];
}
function readObjectData(reader, resources) {
  const read = READERS_BY_ID.get(reader.type)?.[1];
  return read ? read(reader, resources) : readTypeTree(reader);
}
var FIELD_MAPPERS = {
  Texture2D: toTexture2DFields,
  Cubemap: toCubemapFields,
  Texture2DArray: toTexture2DArrayFields,
  Texture3D: toTexture3DFields,
  AssetBundle: toAssetBundleFields,
  TextAsset: toTextAssetFields,
  MonoScript: toMonoScriptFields,
  MonoBehaviour: toMonoBehaviourFields,
  Material: toMaterialFields,
  Shader: toShaderFields,
  AudioClip: toAudioClipFields,
  Font: toFontFields,
  VideoClip: toVideoClipFields,
  MovieTexture: toMovieTextureFields,
  Sprite: toSpriteFields,
  SpriteAtlas: toSpriteAtlasFields,
  Mesh: toMeshFields,
  Avatar: toAvatarFields,
  AnimatorController: toAnimatorControllerFields,
  Animator: toAnimatorFields,
  Animation: toAnimationFields,
  AnimatorOverrideController: toAnimatorOverrideControllerFields,
  AnimationClip: toAnimationClipFields,
  GameObject: toGameObjectFields,
  Transform: toTransformFields,
  RectTransform: toRectTransformFields,
  MeshFilter: toMeshFilterFields,
  MeshRenderer: toMeshRendererFields,
  SkinnedMeshRenderer: toSkinnedMeshRendererFields
};
function readAssetData(reader) {
  const data = reader.read();
  const name = classReaderName(reader.type);
  if (name === void 0)
    return data;
  const map = FIELD_MAPPERS[name];
  return map(data, reader);
}
function readTexture2DData(reader, resources) {
  return withImageData(readTexture2D(reader), reader, resources);
}
function withImageData(texture2, reader, resources) {
  const inline = texture2["image data"];
  if (inline.length > 0)
    return { ...texture2, imageData: inline, platform: reader.platform };
  const stream = texture2.m_StreamData;
  if (!stream?.path) {
    if (texture2.m_Width === 0 || texture2.m_Height === 0) {
      return { ...texture2, imageData: inline, platform: reader.platform };
    }
    throw new CorruptError(`${classIdName(reader.type) ?? `class ${reader.type}`} ${reader.pathId} has no image data, neither inline nor in a .resS (image data is empty and m_StreamData.path names no file)`);
  }
  if (!resources)
    throw new ResourceNotFoundError(stream.path, baseName(stream.path));
  return { ...texture2, imageData: resources(stream, reader), platform: reader.platform };
}
function readMonoBehaviourData(reader) {
  if (typeTreeOf(reader))
    return readTypeTree(reader);
  return readMonoBehaviour(reader);
}
var NAMED_CLASSES = /* @__PURE__ */ new Set([
  ClassID.AnimationClip,
  ClassID.AnimatorController,
  ClassID.AnimatorOverrideController,
  ClassID.AssetBundle,
  ClassID.AssetBundleManifest,
  ClassID.AudioClip,
  ClassID.Avatar,
  ClassID.Cubemap,
  ClassID.Font,
  ClassID.Material,
  ClassID.Mesh,
  ClassID.MonoScript,
  ClassID.MovieTexture,
  ClassID.Shader,
  ClassID.Sprite,
  ClassID.SpriteAtlas,
  ClassID.TextAsset,
  ClassID.Texture2D,
  ClassID.Texture2DArray,
  ClassID.Texture3D,
  ClassID.VideoClip
]);
function makeAsset(reader, source, containers, env) {
  const typeName = classIdName(reader.type) ?? `class ${reader.type}`;
  let name;
  let data;
  let read = false;
  const asset = {
    type: classReaderName(reader.type) ?? "Other",
    typeName,
    classId: reader.type,
    get name() {
      if (name === void 0)
        name = inContext(source, reader, () => readName(reader));
      return name;
    },
    get path() {
      return containers().pathOf.get(reader);
    },
    pathId: reader.pathId,
    file: reader.fileName,
    byteSize: reader.byteSize,
    get data() {
      if (!read) {
        data = inContext(source, reader, () => readAssetData(reader));
        read = true;
      }
      return data;
    },
    reader,
    env
  };
  return asset;
}
function readName(reader) {
  if (reader.type === ClassID.Shader) {
    try {
      return readShader(reader).m_ParsedForm.m_Name;
    } catch (error) {
      if (!(error instanceof UnsupportedError || error instanceof CorruptError))
        throw error;
    }
  }
  const nodes = reader.serializedType?.nodes;
  if (nodes && nodes.length > 0)
    return readTypeTreeName(reader) ?? "";
  if (NAMED_CLASSES.has(reader.type))
    return readNamedObject(reader).m_Name;
  if (reader.type === ClassID.MonoBehaviour)
    return readMonoBehaviour(reader).m_Name;
  if (reader.type === ClassID.GameObject) {
    try {
      return readGameObjectName(reader);
    } catch (error) {
      if (!(error instanceof UnsupportedError))
        throw error;
    }
  }
  return "";
}
function indexContainers(assets, resolve) {
  const pathOf = /* @__PURE__ */ new Map();
  const byPath = /* @__PURE__ */ new Map();
  for (const bundle of assets) {
    if (bundle.type !== "AssetBundle")
      continue;
    for (const [path, info] of bundle.data.container) {
      const target = resolve(info.asset, bundle.reader);
      if (target.status !== "found")
        continue;
      if (!pathOf.has(target.object))
        pathOf.set(target.object, path);
      const key = path.toLowerCase();
      if (!byPath.has(key))
        byPath.set(key, target.object);
    }
  }
  return { pathOf, byPath };
}
function inContext(source, reader, read) {
  try {
    return read();
  } catch (error) {
    if (error instanceof Error) {
      const typeName = classIdName(reader.type) ?? `class ${reader.type}`;
      error.message = `${source}: ${typeName} ${reader.pathId}: ${error.message}`;
    }
    throw error;
  }
}
var resourceReaders = /* @__PURE__ */ new WeakMap();
function setResourceReader(reader, resources) {
  resourceReaders.set(reader, resources);
}
var ObjectReader = class extends BinaryReader {
  /**
   * @param data the whole SerializedFile the object table was read from
   * @param file the parsed header and metadata of `data`
   * @param info one entry of `file.objects`
   * @param fileName the name of the file `data` is, for {@link fileName}:
   *   `load()` passes the last component of its path; omit it when unknown
   * @throws {CorruptError} when the object's data runs past the end of `data`
   */
  constructor(data, file, info, fileName = "") {
    const { pathId, byteStart, byteSize } = info;
    const end = byteStart + byteSize;
    if (end > data.length) {
      throw new CorruptError(`object ${pathId} data at ${byteStart} of ${byteSize} bytes ends at ${end}, past the end of the ${data.length}-byte file`);
    }
    super(data.subarray(byteStart, end), file.bigEndian ? "big" : "little");
    this.pathId = pathId;
    this.type = info.classId;
    this.byteStart = byteStart;
    this.byteSize = byteSize;
    this.serializedType = info.serializedType;
    this.format = file.header.version;
    this.version = file.version;
    this.buildType = file.buildType;
    this.unityVersion = file.unityVersion;
    this.platform = file.targetPlatform;
    this.refTypes = file.refTypes;
    this.fileName = fileName;
  }
  /**
   * Read a Vector3: three floats from Unity 5.4 on, and before it a Vector4
   * whose `w` is read and dropped.
   *
   * @throws {CorruptError} past the end of the object
   */
  readVector3() {
    const [major, minor] = this.version;
    if (major < 5 || major === 5 && minor < 4)
      return readVector4AsVector3(this);
    return { x: this.readFloat32(), y: this.readFloat32(), z: this.readFloat32() };
  }
  /**
   * Read `length` Vector3s (see {@link readVector3}), or an `Int32` count and
   * then that many when `length` is not given.
   *
   * @param length how many to read; omit to read the count from the data
   * @throws {CorruptError} when the count is negative or larger than the bytes
   *   left, or past the end of the object
   */
  readVector3Array(length) {
    const count2 = length ?? readCount(this, "Vector3");
    const out = [];
    for (let i = 0; i < count2; i++)
      out.push(this.readVector3());
    return out;
  }
  /**
   * Read an XForm: a Vector3 translation (see {@link readVector3}), a
   * quaternion and a Vector3 scale.
   *
   * @throws {CorruptError} past the end of the object
   */
  readXForm() {
    return { t: this.readVector3(), q: readQuaternion(this), s: this.readVector3() };
  }
  /**
   * Read an XForm stored with Vector4 translation and scale, whatever the
   * version; their `w` is read and dropped, as upstream's conversion to
   * Vector3 does.
   *
   * @throws {CorruptError} past the end of the object
   */
  readXForm4() {
    return {
      t: readVector4AsVector3(this),
      q: readQuaternion(this),
      s: readVector4AsVector3(this)
    };
  }
  /**
   * Read the whole object into a plain JS object by walking its type tree; see
   * the `readTypeTree` function for the value shapes.
   *
   * @throws {UnsupportedError} when the file has no type tree for the object
   *   and none was supplied (`LoadOptions.typeTrees`)
   * @throws {CorruptError} when the data does not match the type tree, or does
   *   not end exactly at `byteSize`
   */
  readTypeTree() {
    return readTypeTree(this);
  }
  /**
   * Read the whole object: with the hardcoded reader of its class when there
   * is one, as upstream does, and with {@link readTypeTree} otherwise.
   *
   * The classes with a hardcoded reader are the keys of `CLASS_READERS` in
   * `classes/registry.ts`, the one list of them, and {@link ObjectData} is the
   * union of what they return; each result type there documents its shape. A
   * reader that needs a resource file (a `Texture2D`'s `.resS` / `.resource`,
   * named by `m_StreamData`) reads it through the env that built this reader.
   *
   * `MonoBehaviour` is the exception: its hardcoded reader reads only the
   * header, so when the file has a type tree, or `load()` was given the
   * script's in `LoadOptions.typeTrees`, `read()` is the whole
   * {@link readTypeTree} result, the script's fields included, and only
   * without one is it the header `readMonoBehaviour` reads.
   *
   * When a hardcoded reader refuses an object, `read()` throws; it does not
   * fall back to the type tree. Call {@link readTypeTree} for that.
   *
   * **`T` is not checked.** It is the caller's claim about the result, an
   * unchecked cast of the `ObjectData` union, and nothing at run time makes it
   * true. Pick it after checking {@link type}, as in
   * `if (obj.type === ClassID.Texture2D) decodeTexture2D(obj.read())`, where
   * it is inferred from the parameter; without it the result is the union.
   * The type system does not stop `decodeTexture2D(obj.read())` on any other
   * class either, so a consumer such as `decodeTexture2D` must validate its
   * input at run time rather than trust the type.
   *
   * @throws {UnsupportedError} of kind `"Unity version"`, with the file's own
   *   `unityVersion` as `found`, when a version-gated class reader has no
   *   layout for the file's version: one it has no layout data for (such as
   *   below Unity 3.4), or an unknown one (`[0, 0, 0, 0]`: version-stripped, or
   *   a loose file below format 7) unless the file's format and the object's
   *   own bytes leave exactly one candidate layout (the rule on epic #36). So
   *   `Texture2D` and `MonoScript` refuse every version-stripped file, while
   *   `TextAsset` (from format 7) and `AssetBundle` (from format 16) read one
   *   where the bytes decide. An editor file's header of an unknown or pre-3.4
   *   version is refused the same way. Each reader's JSDoc gives its exact
   *   conditions.
   * @throws {UnsupportedError} of kind `"build target"`, found `"NoTarget"`,
   *   when a class reader that does not read editor-only fields gets a file
   *   built for the editor (`BuildTarget.NoTarget`), such as a `Texture2D` or
   *   a `MonoScript`. `MonoBehaviour`'s header reader refuses one too, but
   *   `read()` reaches it only when the file has no type tree, and Unity
   *   always writes one into an editor file.
   * @throws {UnsupportedError} for a `Mesh` whose vertices or triangles cannot
   *   be decoded: a submesh of lines or points (kind `"mesh topology"`), a
   *   vertex format Unity does not define or bone data in the wrong kind of
   *   format (`"vertex format"`), more than four bones per vertex
   *   (`"bones per vertex"`)
   * @throws {UnsupportedError} of kind `"object without a type tree"`, naming
   *   the class id and path id, for a class without a hardcoded reader in a
   *   file built without type trees; and whatever else {@link readTypeTree}
   *   refuses
   * @throws {ResourceNotFoundError} when the data is in a resource file that
   *   was not passed to `load()`; always, for data in a resource file, when
   *   this reader was not built by `load()`
   * @throws {CorruptError} when the data does not hold together, for example:
   *   the object ends early, a count or length the reader checks is negative
   *   or runs past the object's end, a reader that reads the whole object
   *   finds bytes left after its last field, or the type tree read does not
   *   end exactly at `byteSize`; when a `Texture2D`'s `m_StreamData.offset` is
   *   2^53 or above, or the resource range runs past the end of its file; when
   *   a `Texture2D` of non-zero size has no image data, inline or in a resource file;
   *   when a `Mesh`'s vertex attributes, indices or packed vectors run past
   *   the bytes that hold them;
   *   and whatever else {@link readTypeTree} throws, such as for a malformed
   *   type tree or an undeclared `[SerializeReference]` type
   */
  read() {
    return readObjectData(this, resourceReaders.get(this));
  }
};
function readVector4AsVector3(reader) {
  const v = { x: reader.readFloat32(), y: reader.readFloat32(), z: reader.readFloat32() };
  reader.readFloat32();
  return v;
}
function readQuaternion(reader) {
  return {
    x: reader.readFloat32(),
    y: reader.readFloat32(),
    z: reader.readFloat32(),
    w: reader.readFloat32()
  };
}
var SCRIPT_ID = /^[0-9a-f]{32}$/i;
function readTypeTreesOption(option) {
  if (option === null || typeof option !== "object" || Array.isArray(option)) {
    throw new TypeError("typeTrees must be an object of type tree node arrays");
  }
  const out = /* @__PURE__ */ new Map();
  for (const [given, list] of Object.entries(option)) {
    const what = `typeTrees[${JSON.stringify(given)}]`;
    const isId = SCRIPT_ID.test(given);
    const key = isId ? given.toLowerCase() : given;
    if (!isId && !given.includes(":")) {
      throw new RangeError(`${what}: a key is "<assembly>:<namespace>.<class>" or a 32-digit hex script id`);
    }
    if (out.has(key))
      throw new RangeError(`${what}: the same script id is given twice`);
    if (!Array.isArray(list))
      throw new TypeError(`${what} must be an array of nodes`);
    if (list.length === 0)
      throw new RangeError(`${what} is empty`);
    out.set(key, list.map((node, i) => toNode(node, i, list, what)));
  }
  return out;
}
function toNode(node, i, list, what) {
  const at = `${what}[${i}]`;
  if (node === null || typeof node !== "object")
    throw new TypeError(`${at} is not a node`);
  const n2 = node;
  for (const field of ["type", "name"]) {
    if (typeof n2[field] !== "string")
      throw new TypeError(`${at}.${field} must be a string`);
  }
  for (const field of ["level", "byteSize", "metaFlag", "typeFlags", "version"]) {
    const optional = field === "typeFlags" || field === "version";
    if ((n2[field] !== void 0 || !optional) && !Number.isInteger(n2[field])) {
      throw new TypeError(`${at}.${field} must be an integer`);
    }
  }
  const level = n2.level;
  const previous = i > 0 ? list[i - 1].level : -1;
  if (i === 0 ? level !== 0 : level < 1 || level > previous + 1) {
    throw new RangeError(`${at}.level is ${level}; the root is level 0 and each node at most one deeper than the one before`);
  }
  return {
    type: n2.type,
    name: n2.name,
    byteSize: n2.byteSize,
    index: i,
    typeFlags: n2.typeFlags ?? 0,
    version: n2.version ?? 0,
    metaFlag: n2.metaFlag,
    level,
    typeStrOffset: 0,
    nameStrOffset: 0,
    refTypeHash: 0n
  };
}
function supplyTypeTrees(objects, trees2, resolve) {
  for (const reader of objects) {
    if (reader.type !== ClassID.MonoBehaviour)
      continue;
    const own = reader.serializedType?.nodes;
    if (own && own.length > 0)
      continue;
    let found;
    setTypeTreeSupplier(reader, () => {
      if (found === void 0)
        found = lookUp(reader, trees2, resolve);
      return found;
    });
  }
}
function lookUp(reader, trees2, resolve) {
  const name = scriptName(reader, resolve);
  const byName = name === void 0 ? void 0 : trees2.get(name);
  if (byName)
    return { nodes: byName, script: name };
  const id = reader.serializedType?.scriptId;
  if (!id)
    return null;
  const hex = Array.from(id, (b) => b.toString(16).padStart(2, "0")).join("");
  const byId = trees2.get(hex);
  return byId ? { nodes: byId, script: name === void 0 ? hex : `${name} (${hex})` } : null;
}
function scriptName(reader, resolve) {
  try {
    const target = resolve(readMonoBehaviour(reader).m_Script, reader);
    if (target.status !== "found" || target.object.type !== ClassID.MonoScript)
      return void 0;
    const script = readMonoScript(target.object);
    const ns = script.m_Namespace ? `${script.m_Namespace}.` : "";
    return `${script.m_AssemblyName}:${ns}${script.m_ClassName}`;
  } catch (error) {
    if (error instanceof UnsupportedError || error instanceof CorruptError)
      return void 0;
    throw error;
  }
}
var MAX_DEPTH = 16;
var STRIPPED_VERSION = "0.0.0";
var SIGNED_CONTAINERS = [
  "UnityFS",
  "UnityWeb",
  "UnityRaw",
  "UnityWebData",
  "UnityArchive"
];
var envIndexes = /* @__PURE__ */ new WeakMap();
function containerOf(env, object) {
  return envIndexes.get(env)?.().sourceOf.get(object)?.container;
}
function load(inputs, options = {}) {
  const { unityVersion, typeTrees } = options;
  if (unityVersion !== void 0) {
    if (typeof unityVersion !== "string")
      throw new TypeError("unityVersion must be a string");
    if (!/^[1-9]\d*\.\d+\.\d+(?:[A-Za-z]+\d+.*)?$/s.test(unityVersion)) {
      throw new RangeError(`unityVersion ${JSON.stringify(unityVersion)} does not name an editor`);
    }
  }
  const supplied = typeTrees === void 0 ? void 0 : readTypeTreesOption(typeTrees);
  const out = { files: [], serialized: [], byName: /* @__PURE__ */ new Map(), lastContainer: 0 };
  const list = isList$1(inputs) ? inputs : [inputs];
  list.forEach((input, index2) => {
    const { name, data } = toInput(input, index2);
    ingest(name, data, 0, false, "", void 0, 0, out);
  });
  let index;
  const indexed = () => {
    if (index)
      return index;
    index = indexSerializedFiles(out.serialized, unityVersion);
    const readResource = env.readResource.bind(env);
    for (const object of index.objects)
      setResourceReader(object, readResource);
    if (supplied)
      supplyTypeTrees(index.objects, supplied, env.resolve.bind(env));
    return index;
  };
  let assetIndex;
  const assetsIndexed = () => {
    if (assetIndex)
      return assetIndex;
    const { objects, sourceOf } = indexed();
    const assetOf = /* @__PURE__ */ new Map();
    const assets = objects.map((object) => {
      const asset = makeAsset(object, sourceOf.get(object).source, containersIndexed, env);
      assetOf.set(object, asset);
      return asset;
    });
    assetIndex = { assets, assetOf };
    return assetIndex;
  };
  let containers;
  const containersIndexed = () => {
    containers ?? (containers = indexContainers(assetsIndexed().assets, env.resolve.bind(env)));
    return containers;
  };
  const env = {
    files: out.files,
    get objects() {
      return indexed().objects;
    },
    *assets(...types) {
      const keep2 = types.length > 0 ? new Set(types) : void 0;
      for (const asset of assetsIndexed().assets) {
        if (!keep2 || keep2.has(asset.type))
          yield asset;
      }
    },
    get(path) {
      const object = containersIndexed().byPath.get(path.toLowerCase());
      return object && assetsIndexed().assetOf.get(object);
    },
    resolve(pptr, from) {
      const { sourceOf, byName } = indexed();
      const source = sourceOf.get(from);
      if (!source) {
        throw new Error(`object ${from.pathId} was not loaded by this env`);
      }
      return resolvePPtr(pptr, source, (fileName) => {
        const candidates = byName.get(fileName.toLowerCase());
        return candidates && pickByContainer(candidates, source.container);
      });
    },
    readResource(ref, from) {
      const source = indexed().sourceOf.get(from);
      if (!source) {
        throw new Error(`object ${from.pathId} was not loaded by this env`);
      }
      return readRange(findResource(ref.path, source.container, out.byName), ref);
    }
  };
  envIndexes.set(env, indexed);
  return env;
}
function isList$1(inputs) {
  return Array.isArray(inputs);
}
function toInput(input, index) {
  const named = typeof input === "object" && input !== null && "data" in input;
  const name = (named ? input.name : void 0) ?? `input ${index}`;
  const data = named ? input.data : input;
  if (data instanceof Uint8Array)
    return { name, data };
  if (Object.prototype.toString.call(data) === "[object ArrayBuffer]") {
    return { name, data: new Uint8Array(data) };
  }
  throw new TypeError(`${name}: expected a Uint8Array, an ArrayBuffer or { name, data }`);
}
function findResource(path, container, byName) {
  const fileName = baseName(path);
  const candidates = fileName ? byName.get(fileName.toLowerCase()) : void 0;
  if (!candidates)
    throw new ResourceNotFoundError(path, fileName);
  return pickByContainer(candidates, container).file;
}
function pickByContainer(candidates, container) {
  return candidates.find((c) => c.container === container) ?? candidates[0];
}
function readRange({ path, data }, { offset, size }) {
  for (const [what, value] of [["offset", offset], ["size", size]]) {
    if (typeof value === "bigint") {
      throw new RangeError(`${path}: resource ${what} ${value}n is a bigint; convert it to a number, refusing 2^53 and above (D9)`);
    }
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${path}: resource ${what} ${value} is not a whole number in 0..2^53 (D9)`);
    }
  }
  if (offset + size > data.length) {
    throw new CorruptError(`${path}: resource range ${offset}+${size} runs past the end of ${data.length} bytes`);
  }
  return data.subarray(offset, offset + size);
}
function indexSerializedFiles(candidates, unityVersion) {
  const objects = [];
  const sourceOf = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const { source, path, data, revision, container } of candidates) {
    let entry;
    try {
      entry = readEntry(path, data, revision, container, source, unityVersion);
    } catch (error) {
      throw withSource(source, error);
    }
    for (const object of entry.objects.values()) {
      objects.push(object);
      sourceOf.set(object, entry);
    }
    const key = entry.name.toLowerCase();
    const same = byName.get(key);
    if (same)
      same.push(entry);
    else
      byName.set(key, [entry]);
  }
  return { objects, sourceOf, byName };
}
function readEntry(path, data, revision, container, source, unityVersion) {
  const file = readSerializedFile(data);
  const stripped = file.unityVersion === STRIPPED_VERSION;
  if (revision && (file.header.version < SerializedFileFormatVersion.Unknown_7 || stripped)) {
    setUnityVersion(file, revision);
  }
  if (unityVersion && (file.header.version < SerializedFileFormatVersion.Unknown_7 || stripped) && file.version.every((part) => part === 0)) {
    setUnityVersion(file, unityVersion);
  }
  const name = baseName(path);
  const objects = /* @__PURE__ */ new Map();
  for (const info of file.objects) {
    if (objects.has(info.pathId)) {
      throw new CorruptError(`object table lists path id ${info.pathId} twice`);
    }
    objects.set(info.pathId, new ObjectReader(data, file, info, name));
  }
  return { name, file, objects, container, source };
}
function ingest(name, data, depth, packed, trail, revision, container, out) {
  try {
    openFile(name, data, depth, packed, trail, revision, container, out);
  } catch (error) {
    throw withSource(name, error);
  }
}
function openFile(name, data, depth, packed, trail, revision, container, out) {
  if (depth > MAX_DEPTH) {
    throw new UnsupportedError("container nesting", depth, `above the ${MAX_DEPTH} level limit`);
  }
  const type = detectFileType(data);
  if (type === "resource" || packed && !SIGNED_CONTAINERS.includes(type)) {
    keep(name, data, type, trail, revision, container, out);
    return;
  }
  const inner = `${trail}${name}: `;
  switch (detectContainer(data)) {
    case "serialized":
      keep(name, data, type, trail, revision, container, out);
      return;
    // Inflating is async (`DecompressionStream`) and this is sync (D4), so
    // `open()` unwraps gzip before it gets here; only a node is ever kept.
    case "gzip":
      throw new UnsupportedError("container", "gzip", "load() is sync and cannot inflate it; pass the file to open(), which unwraps it, or unwrap it with await gunzip(bytes) first");
    case "UnityWebData": {
      const own = ++out.lastContainer;
      for (const file of readWebFile(data).files) {
        ingest(file.path, file.data, depth + 1, true, inner, void 0, own, out);
      }
      return;
    }
    default: {
      const bundle = readBundle(data);
      const { unityRevision } = bundle.header;
      const own = ++out.lastContainer;
      for (const file of bundle.files) {
        ingest(file.path, file.data, depth + 1, true, inner, unityRevision, own, out);
      }
    }
  }
}
function keep(name, data, type, trail, revision, container, out) {
  if (type === "serialized") {
    out.serialized.push({ source: `${trail}${name}`, path: name, data, revision, container });
  }
  const file = { path: name, data };
  out.files.push(file);
  const key = baseName(name).toLowerCase();
  const same = out.byName.get(key);
  if (same)
    same.push({ file, container });
  else
    out.byName.set(key, [{ file, container }]);
}
function withSource(name, error) {
  if (error instanceof Error)
    error.message = `${name}: ${error.message}`;
  return error;
}
var STREAM_READERS = /* @__PURE__ */ new Map([
  [ClassID.Texture2D, [readTexture2D, "m_StreamData"]],
  [ClassID.Cubemap, [readCubemap, "m_StreamData"]],
  [ClassID.Texture2DArray, [readTexture2DArray, "m_StreamData"]],
  [ClassID.Texture3D, [readTexture3D, "m_StreamData"]],
  [ClassID.Mesh, [readMesh, "m_StreamData"]],
  [ClassID.AudioClip, [readAudioClip, "m_Resource"]],
  [ClassID.VideoClip, [readVideoClip, "m_ExternalResources"]]
]);
var F32 = new Float32Array(1);
var U32 = new Uint32Array(F32.buffer);
function resolveOrThrow(env, pptr, from, what, classId) {
  const resolution = env.resolve(pptr, from);
  switch (resolution.status) {
    case "found": {
      const object = resolution.object;
      if (classId !== void 0 && object.type !== classId) {
        throw new CorruptError(`${what} (path id ${object.pathId}) is class ${object.type}, not ${classId}`);
      }
      return object;
    }
    case "fileNotLoaded": {
      const { fileName } = resolution;
      const error = new ResourceNotFoundError(fileName, fileName);
      const dependencies = declaredDependencies(env, from);
      error.message = `${what} (path id ${pptr.m_PathID}) is in ${fileName}, which is not loaded: pass it to load() too` + (dependencies.length > 0 ? ` (this bundle declares dependencies: ${dependencies.join(", ")})` : "");
      throw error;
    }
    case "null":
      throw new CorruptError(`${what} is a null pointer`);
    case "fileIdOutOfRange":
      throw new CorruptError(`${what} has file id ${pptr.m_FileID}, past the file's externals`);
    case "objectNotFound":
      throw new CorruptError(`${what} (path id ${pptr.m_PathID}) is not in ${resolution.fileName}`);
  }
}
function declaredDependencies(env, from) {
  const container = containerOf(env, from);
  const sameFileOnly = container === void 0 || container === 0;
  const names = /* @__PURE__ */ new Set();
  for (const object of env.objects) {
    if (object.type !== ClassID.AssetBundle)
      continue;
    if (containerOf(env, object) !== container)
      continue;
    if (sameFileOnly && object.fileName !== from.fileName)
      continue;
    const at = object.position;
    try {
      for (const name of readAssetBundle(object).m_Dependencies ?? [])
        names.add(name);
    } catch {
    } finally {
      object.position = at;
    }
  }
  return [...names];
}
var TextureFormat = {
  Alpha8: 1,
  ARGB4444: 2,
  RGB24: 3,
  RGBA32: 4,
  ARGB32: 5,
  ARGBFloat: 6,
  RGB565: 7,
  BGR24: 8,
  R16: 9,
  DXT1: 10,
  DXT3: 11,
  DXT5: 12,
  RGBA4444: 13,
  BGRA32: 14,
  RHalf: 15,
  RGHalf: 16,
  RGBAHalf: 17,
  RFloat: 18,
  RGFloat: 19,
  RGBAFloat: 20,
  YUY2: 21,
  RGB9e5Float: 22,
  RGBFloat: 23,
  BC6H: 24,
  BC7: 25,
  BC4: 26,
  BC5: 27,
  DXT1Crunched: 28,
  DXT5Crunched: 29,
  PVRTC_RGB2: 30,
  PVRTC_RGBA2: 31,
  PVRTC_RGB4: 32,
  PVRTC_RGBA4: 33,
  ETC_RGB4: 34,
  ATC_RGB4: 35,
  ATC_RGBA8: 36,
  EAC_R: 41,
  EAC_R_SIGNED: 42,
  EAC_RG: 43,
  EAC_RG_SIGNED: 44,
  ETC2_RGB: 45,
  ETC2_RGBA1: 46,
  ETC2_RGBA8: 47,
  ASTC_RGB_4x4: 48,
  ASTC_RGB_5x5: 49,
  ASTC_RGB_6x6: 50,
  ASTC_RGB_8x8: 51,
  ASTC_RGB_10x10: 52,
  ASTC_RGB_12x12: 53,
  ASTC_RGBA_4x4: 54,
  ASTC_RGBA_5x5: 55,
  ASTC_RGBA_6x6: 56,
  ASTC_RGBA_8x8: 57,
  ASTC_RGBA_10x10: 58,
  ASTC_RGBA_12x12: 59,
  ETC_RGB4_3DS: 60,
  ETC_RGBA8_3DS: 61,
  RG16: 62,
  R8: 63,
  ETC_RGB4Crunched: 64,
  ETC2_RGBA8Crunched: 65,
  ASTC_HDR_4x4: 66,
  ASTC_HDR_5x5: 67,
  ASTC_HDR_6x6: 68,
  ASTC_HDR_8x8: 69,
  ASTC_HDR_10x10: 70,
  ASTC_HDR_12x12: 71,
  RG32: 72,
  RGB48: 73,
  RGBA64: 74
};
var GraphicsFormat = {
  R8G8B8A8_SRGB: 4,
  R8G8B8A8_UNorm: 8,
  RGBA_DXT1_SRGB: 96,
  RGBA_DXT1_UNorm: 97,
  RGBA_BC7_SRGB: 108,
  RGBA_BC7_UNorm: 109,
  RGBA_ETC2_SRGB: 123,
  RGBA_ETC2_UNorm: 124,
  RGBA_ASTC4X4_SRGB: 129,
  RGBA_ASTC4X4_UNorm: 130
};
var TO_TEXTURE_FORMAT = /* @__PURE__ */ new Map([
  [GraphicsFormat.R8G8B8A8_SRGB, TextureFormat.RGBA32],
  [GraphicsFormat.R8G8B8A8_UNorm, TextureFormat.RGBA32],
  [GraphicsFormat.RGBA_DXT1_SRGB, TextureFormat.DXT1],
  [GraphicsFormat.RGBA_DXT1_UNorm, TextureFormat.DXT1],
  [GraphicsFormat.RGBA_BC7_SRGB, TextureFormat.BC7],
  [GraphicsFormat.RGBA_BC7_UNorm, TextureFormat.BC7],
  [GraphicsFormat.RGBA_ETC2_SRGB, TextureFormat.ETC2_RGBA8],
  [GraphicsFormat.RGBA_ETC2_UNorm, TextureFormat.ETC2_RGBA8],
  [GraphicsFormat.RGBA_ASTC4X4_SRGB, TextureFormat.ASTC_RGB_4x4],
  [GraphicsFormat.RGBA_ASTC4X4_UNorm, TextureFormat.ASTC_RGB_4x4]
]);

// node_modules/texture2ddecoder-wasm/dist/index.mjs
var e = null;
var n = void 0 !== globalThis.WorkerGlobalScope;
var r = "undefined" != typeof window && void 0 !== window.document || n;
var t = "undefined" != typeof process && null != process.versions && null != process.versions.node;
async function loadWasmModuleFactory(e2) {
  if (!t) {
    if (r) {
      if (e2) {
        const n2 = (function(e3) {
          const n3 = globalThis.location;
          return !e3.startsWith("/") || e3.startsWith("//") || "string" != typeof n3?.href ? e3 : new URL(e3, n3.href).href;
        })(`${e2.endsWith(".js") ? e2.replace(/\.js$/, "") : e2.endsWith("/") ? `${e2}texture2ddecoder` : `${e2}/texture2ddecoder`}.js`);
        try {
          const e3 = (await import(
            /* webpackIgnore: true */
            /* turbopackIgnore: true */
            /* @vite-ignore */
            n2
          )).default;
          if ("function" != typeof e3) throw new Error("Invalid WASM module: createModule is not a function");
          return e3;
        } catch (e3) {
          throw new Error(`Failed to load WASM module from ${n2}
Error: ${e3 instanceof Error ? e3.message : String(e3)}
Make sure WASM files are copied to the correct location.
Run: npx texture2ddecoder-copy-wasm public/wasm`);
        }
      }
      throw new Error("Browser environment requires wasmPath parameter.\nUsage: await initialize({ wasmPath: '/wasm' })\nOr copy WASM files: npx texture2ddecoder-copy-wasm public/wasm");
    }
    throw new Error("Unsupported environment (not browser, Web Worker or Node.js)");
  }
  try {
    const e3 = await import("../wasm/texture2ddecoder.js");
    return e3.default || e3;
  } catch (e3) {
    throw new Error(`Failed to load WASM module
Error: ${e3 instanceof Error ? e3.message : String(e3)}

Make sure the package is properly installed with WASM files.
If you're developing locally, run: npm run build:wasm`);
  }
}
async function initialize(n2) {
  if (!e) try {
    const r2 = await loadWasmModuleFactory(n2?.wasmPath), c = {};
    n2?.locateFile ? c.locateFile = n2.locateFile : t && (c.locateFile = (e2, n3) => n3 + e2), e = await r2(c);
  } catch (n3) {
    throw e = null, n3 instanceof Error ? n3 : new Error(String(n3));
  }
}
async function ensureInitialized() {
  e || await initialize();
}
function wasmOutputToUint8Array(e2) {
  if (!e2 || null === e2) return null;
  try {
    const n2 = new Uint8Array(e2.length);
    for (let r2 = 0; r2 < e2.length; r2++) n2[r2] = e2[r2];
    return n2;
  } catch (e3) {
    return null;
  }
}
async function decode_bc1(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc1(c, r2, t2));
}
async function decode_bc3(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc3(c, r2, t2));
}
async function decode_bc4(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc4(c, r2, t2));
}
async function decode_bc5(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc5(c, r2, t2));
}
async function decode_bc6(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc6(c, r2, t2));
}
async function decode_bc7(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_bc7(c, r2, t2));
}
async function decode_pvrtc(n2, r2, t2, c = false) {
  await ensureInitialized();
  const a = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_pvrtc(a, r2, t2, c));
}
async function decode_etc1(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_etc1(c, r2, t2));
}
async function decode_etc2(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_etc2(c, r2, t2));
}
async function decode_etc2a1(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_etc2a1(c, r2, t2));
}
async function decode_etc2a8(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_etc2a8(c, r2, t2));
}
async function decode_eacr(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_eacr(c, r2, t2));
}
async function decode_eacr_signed(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_eacr_signed(c, r2, t2));
}
async function decode_eacrg(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_eacrg(c, r2, t2));
}
async function decode_eacrg_signed(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_eacrg_signed(c, r2, t2));
}
async function decode_atc_rgb4(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_atc_rgb4(c, r2, t2));
}
async function decode_atc_rgba8(n2, r2, t2) {
  await ensureInitialized();
  const c = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_atc_rgba8(c, r2, t2));
}
async function decode_astc(n2, r2, t2, c, a) {
  await ensureInitialized();
  const o = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.decode_astc(o, r2, t2, c, a));
}
async function unpack_crunch(n2) {
  await ensureInitialized();
  const r2 = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.unpack_crunch(r2));
}
async function unpack_unity_crunch(n2) {
  await ensureInitialized();
  const r2 = n2 instanceof ArrayBuffer ? new Uint8Array(n2) : n2;
  return wasmOutputToUint8Array(e.unpack_unity_crunch(r2));
}

// node_modules/unity-asset-reader-texture/dist/index.mjs
var BYTES_PER_PIXEL = /* @__PURE__ */ new Map([
  [TextureFormat.Alpha8, 1],
  [TextureFormat.ARGB4444, 2],
  [TextureFormat.RGB24, 3],
  [TextureFormat.RGBA32, 4],
  [TextureFormat.ARGB32, 4],
  [TextureFormat.RGB565, 2],
  [TextureFormat.R16, 2],
  [TextureFormat.RGBA4444, 2],
  [TextureFormat.BGRA32, 4],
  [TextureFormat.RHalf, 2],
  [TextureFormat.RGHalf, 4],
  [TextureFormat.RGBAHalf, 8],
  [TextureFormat.RFloat, 4],
  [TextureFormat.RGFloat, 8],
  [TextureFormat.RGBAFloat, 16],
  [TextureFormat.YUY2, 2],
  // 4 bytes per two pixels
  [TextureFormat.RGB9e5Float, 4],
  [TextureFormat.R8, 1],
  [TextureFormat.RG16, 2],
  [TextureFormat.RG32, 4],
  [TextureFormat.RGB48, 6],
  [TextureFormat.RGBA64, 8]
]);
function convertPlain(data, width, height, format) {
  const bpp = BYTES_PER_PIXEL.get(format);
  if (bpp === void 0) {
    throw new UnsupportedError("texture format", format, "not a plain format");
  }
  if (!Number.isInteger(width) || width < 0 || !Number.isInteger(height) || height < 0) {
    throw new CorruptError(`texture size ${width} x ${height} is not a non-negative integer size`);
  }
  if (format === TextureFormat.YUY2 && width % 2 !== 0) {
    throw new UnsupportedError("YUY2 texture width", width, "YUY2 packs pixels in pairs");
  }
  const pixels = width * height;
  const need = pixels * bpp;
  if (data.length < need) {
    throw new CorruptError(`format ${format} image data is ${data.length} bytes, ${width} x ${height} needs ${need}`);
  }
  const out = new Uint8Array(pixels * 4);
  const view2 = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (i) => view2.getUint16(i, true);
  const f322 = (i) => view2.getFloat32(i, true);
  const half = (i) => halfToFloat2(view2.getUint16(i, true));
  switch (format) {
    case TextureFormat.Alpha8:
      for (let i = 0; i < pixels; i++) {
        out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255;
        out[i * 4 + 3] = data[i];
      }
      break;
    case TextureFormat.ARGB4444:
      for (let i = 0; i < pixels; i++) {
        const p = u16(i * 2);
        put(out, i, nibble(p >> 8), nibble(p >> 4), nibble(p), nibble(p >> 12));
      }
      break;
    case TextureFormat.RGB24:
      for (let i = 0; i < pixels; i++) {
        put(out, i, data[i * 3], data[i * 3 + 1], data[i * 3 + 2], 255);
      }
      break;
    case TextureFormat.RGBA32:
      out.set(data.subarray(0, need));
      break;
    case TextureFormat.ARGB32:
      for (let i = 0; i < pixels; i++) {
        put(out, i, data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3], data[i * 4]);
      }
      break;
    case TextureFormat.RGB565:
      for (let i = 0; i < pixels; i++) {
        const p = u16(i * 2);
        put(out, i, p >> 8 & 248 | p >> 13, p >> 3 & 252 | p >> 9 & 3, p << 3 & 248 | p >> 2 & 7, 255);
      }
      break;
    case TextureFormat.R16:
      for (let i = 0; i < pixels; i++)
        put(out, i, downscale16(u16(i * 2)), 0, 0, 255);
      break;
    case TextureFormat.R8:
      for (let i = 0; i < pixels; i++)
        put(out, i, data[i], 0, 0, 255);
      break;
    case TextureFormat.RG16:
      for (let i = 0; i < pixels; i++) {
        put(out, i, data[i * 2], data[i * 2 + 1], 0, 255);
      }
      break;
    case TextureFormat.RG32:
    case TextureFormat.RGB48:
    case TextureFormat.RGBA64:
      for (let i = 0; i < pixels; i++) {
        const o = i * bpp;
        put(out, i, downscale16(u16(o)), downscale16(u16(o + 2)), bpp >= 6 ? downscale16(u16(o + 4)) : 0, bpp === 8 ? downscale16(u16(o + 6)) : 255);
      }
      break;
    case TextureFormat.RGBA4444:
      for (let i = 0; i < pixels; i++) {
        const p = u16(i * 2);
        put(out, i, nibble(p >> 12), nibble(p >> 8), nibble(p >> 4), nibble(p));
      }
      break;
    case TextureFormat.BGRA32:
      for (let i = 0; i < pixels; i++) {
        put(out, i, data[i * 4 + 2], data[i * 4 + 1], data[i * 4], data[i * 4 + 3]);
      }
      break;
    case TextureFormat.RHalf:
      for (let i = 0; i < pixels; i++)
        put(out, i, unorm(half(i * 2)), 0, 0, 255);
      break;
    case TextureFormat.RGHalf:
      for (let i = 0; i < pixels; i++) {
        put(out, i, unorm(half(i * 4)), unorm(half(i * 4 + 2)), 0, 255);
      }
      break;
    case TextureFormat.RGBAHalf:
      for (let i = 0; i < pixels; i++) {
        const o = i * 8;
        put(out, i, unorm(half(o)), unorm(half(o + 2)), unorm(half(o + 4)), unorm(half(o + 6)));
      }
      break;
    case TextureFormat.RFloat:
      for (let i = 0; i < pixels; i++)
        put(out, i, unorm(f322(i * 4)), 0, 0, 255);
      break;
    case TextureFormat.RGFloat:
      for (let i = 0; i < pixels; i++) {
        put(out, i, unorm(f322(i * 8)), unorm(f322(i * 8 + 4)), 0, 255);
      }
      break;
    case TextureFormat.RGBAFloat:
      for (let i = 0; i < pixels; i++) {
        const o = i * 16;
        put(out, i, unorm(f322(o)), unorm(f322(o + 4)), unorm(f322(o + 8)), unorm(f322(o + 12)));
      }
      break;
    case TextureFormat.YUY2:
      for (let i = 0; i < pixels; i += 2) {
        const y0 = data[i * 2] - 16;
        const d = data[i * 2 + 1] - 128;
        const y1 = data[i * 2 + 2] - 16;
        const e2 = data[i * 2 + 3] - 128;
        yuv(out, i, y0, d, e2);
        yuv(out, i + 1, y1, d, e2);
      }
      break;
    case TextureFormat.RGB9e5Float:
      for (let i = 0; i < pixels; i++) {
        const n2 = view2.getUint32(i * 4, true);
        const scale = 2 ** ((n2 >>> 27) - 24);
        const channel = (shift) => roundByte((n2 >>> shift & 511) * scale * 255);
        put(out, i, channel(0), channel(9), channel(18), 255);
      }
      break;
  }
  return { data: out, width, height };
}
function put(out, i, r2, g, b, a) {
  out[i * 4] = r2;
  out[i * 4 + 1] = g;
  out[i * 4 + 2] = b;
  out[i * 4 + 3] = a;
}
function nibble(v) {
  return (v & 15) * 17;
}
function downscale16(c) {
  return c * 255 + 32895 >> 16;
}
function yuv(out, i, c, d, e2) {
  put(out, i, clamp(298 * c + 409 * e2 + 128 >> 8), clamp(298 * c - 100 * d - 208 * e2 + 128 >> 8), clamp(298 * c + 516 * d + 128 >> 8), 255);
}
function clamp(x) {
  return x < 0 ? 0 : x > 255 ? 255 : x;
}
function unorm(v) {
  return roundByte(Math.fround(v * 255));
}
function roundByte(v) {
  if (!(v > 0))
    return 0;
  if (v >= 255)
    return 255;
  const r2 = Math.round(v);
  return r2 - v === 0.5 && r2 % 2 === 1 ? r2 - 1 : r2;
}
function halfToFloat2(h) {
  const sign = h & 32768 ? -1 : 1;
  const exponent = h >> 10 & 31;
  const mantissa = h & 1023;
  if (exponent === 0)
    return sign * mantissa * 2 ** -24;
  if (exponent === 31)
    return mantissa ? NaN : sign * Infinity;
  return sign * (1024 + mantissa) * 2 ** (exponent - 25);
}
var F = TextureFormat;
var XBOX360_SWAPPED = /* @__PURE__ */ new Set([F.ARGB4444, F.RGB565, F.DXT1, F.DXT5]);
function xbox360Swap(data, platform, format) {
  if (platform !== BuildTarget.XBOX360 || !XBOX360_SWAPPED.has(format))
    return data;
  const out = new Uint8Array(data.length);
  for (let i = 0; i + 1 < data.length; i += 2) {
    out[i] = data[i + 1];
    out[i + 1] = data[i];
  }
  if (data.length % 2 === 1)
    out[data.length - 1] = data[data.length - 1];
  return out;
}
var PLAYSTATION = /* @__PURE__ */ new Map([
  [BuildTarget.PS4, "PS4"],
  [BuildTarget.PS5, "PS5"]
]);
function refuseTiledPlatform(platform) {
  const name = PLAYSTATION.get(platform);
  if (name !== void 0) {
    throw new UnsupportedError("texture platform", platform, `${name} textures may be tiled, and detiling them is not supported yet (#130)`);
  }
}
var SWITCH_TEXEL = /* @__PURE__ */ new Map([
  [F.Alpha8, [16, 1]],
  [F.ARGB4444, [8, 1]],
  [F.RGBA32, [4, 1]],
  [F.ARGB32, [4, 1]],
  [F.ARGBFloat, [1, 1]],
  [F.RGB565, [8, 1]],
  [F.R16, [8, 1]],
  [F.DXT1, [8, 4]],
  [F.DXT5, [4, 4]],
  [F.RGBA4444, [8, 1]],
  [F.BGRA32, [4, 1]],
  [F.BC6H, [4, 4]],
  [F.BC7, [4, 4]],
  [F.BC4, [8, 4]],
  [F.BC5, [4, 4]],
  [F.ASTC_RGB_4x4, [4, 4]],
  [F.ASTC_RGB_5x5, [5, 5]],
  [F.ASTC_RGB_6x6, [6, 6]],
  [F.ASTC_RGB_8x8, [8, 8]],
  [F.ASTC_RGB_10x10, [10, 10]],
  [F.ASTC_RGB_12x12, [12, 12]],
  [F.ASTC_RGBA_4x4, [4, 4]],
  [F.ASTC_RGBA_5x5, [5, 5]],
  [F.ASTC_RGBA_6x6, [6, 6]],
  [F.ASTC_RGBA_8x8, [8, 8]],
  [F.ASTC_RGBA_10x10, [10, 10]],
  [F.ASTC_RGBA_12x12, [12, 12]],
  [F.RG16, [8, 1]],
  [F.R8, [16, 1]]
]);
var GOB_WIDTH = 4;
var GOB_HEIGHT = 8;
var GOB_MAP = Array.from({ length: 32 }, (_, v) => [
  v >> 3 & 2 | v >> 1 & 1,
  v >> 1 & 6 | v & 1
]);
function switchLayout(platform, blob, format, width, height) {
  if (platform !== BuildTarget.Switch || blob === void 0 || blob.length < 12)
    return void 0;
  const log2 = new DataView(blob.buffer, blob.byteOffset, blob.byteLength).getUint32(8, true);
  if (log2 === 0)
    return void 0;
  if (log2 > 5) {
    throw new UnsupportedError("Switch GOBs per block (log2)", log2, "the Tegra block-linear layout has 1 to 32 GOBs per block");
  }
  const stored = format === F.RGB24 ? F.RGBA32 : format === F.BGR24 ? F.BGRA32 : format;
  const texel = SWITCH_TEXEL.get(stored);
  if (texel === void 0) {
    throw new UnsupportedError("Switch-swizzled texture format", format, "no known texel layout");
  }
  const [texelWidth, texelHeight] = texel;
  const gobsPerBlock = 2 ** log2;
  const across = texelWidth * GOB_WIDTH;
  const down = texelHeight * GOB_HEIGHT * gobsPerBlock;
  return {
    format: stored,
    texelWidth,
    texelHeight,
    gobsPerBlock,
    paddedWidth: Math.ceil(width / across) * across,
    paddedHeight: Math.ceil(height / down) * down
  };
}
function deswizzle(data, layout) {
  const { texelWidth, texelHeight, gobsPerBlock, paddedWidth, paddedHeight } = layout;
  const texelsAcross = paddedWidth / texelWidth;
  const texelsDown = paddedHeight / texelHeight;
  const size = texelsAcross * texelsDown * 16;
  if (data.length < size) {
    throw new CorruptError(`Switch-swizzled format ${layout.format} image data is ${data.length} bytes, its ${paddedWidth} x ${paddedHeight} padded level needs ${size}`);
  }
  const out = new Uint8Array(size);
  const gobsAcross = texelsAcross / GOB_WIDTH;
  const blocksDown = texelsDown / GOB_HEIGHT / gobsPerBlock;
  let src = 0;
  for (let block = 0; block < blocksDown; block++) {
    for (let gobX = 0; gobX < gobsAcross; gobX++) {
      for (let gob = 0; gob < gobsPerBlock; gob++) {
        const top = (block * gobsPerBlock + gob) * GOB_HEIGHT;
        for (const [x, y] of GOB_MAP) {
          const dst = ((top + y) * texelsAcross + gobX * GOB_WIDTH + x) * 16;
          out.set(data.subarray(src, src + 16), dst);
          src += 16;
        }
      }
    }
  }
  return out;
}
async function decodeTextureObject(reader, decodedTextures) {
  const cached = decodedTextures?.get(reader);
  if (cached)
    return cached;
  const image = await decodeTexture2D(reader.read());
  decodedTextures?.set(reader, image);
  return image;
}
var block4x4 = (decode2, blockBytes) => ({
  decode: decode2,
  blockWidth: 4,
  blockHeight: 4,
  blockBytes
});
var astc = (size) => ({
  decode: (data, width, height) => decode_astc(data, width, height, size, size),
  blockWidth: size,
  blockHeight: size,
  blockBytes: 16
});
var PVRTC_2BPP = {
  decode: (data, width, height) => decode_pvrtc(data, width, height, true),
  blockWidth: 8,
  blockHeight: 4,
  blockBytes: 8
};
var PVRTC_4BPP = {
  decode: (data, width, height) => decode_pvrtc(data, width, height, false),
  blockWidth: 4,
  blockHeight: 4,
  blockBytes: 8
};
var BLOCK = /* @__PURE__ */ new Map([
  [TextureFormat.DXT1, block4x4(decode_bc1, 8)],
  [TextureFormat.DXT5, block4x4(decode_bc3, 16)],
  [TextureFormat.BC4, block4x4(decode_bc4, 8)],
  [TextureFormat.BC5, block4x4(decode_bc5, 16)],
  [TextureFormat.BC6H, block4x4(decode_bc6, 16)],
  [TextureFormat.BC7, block4x4(decode_bc7, 16)],
  [TextureFormat.PVRTC_RGB2, PVRTC_2BPP],
  [TextureFormat.PVRTC_RGBA2, PVRTC_2BPP],
  [TextureFormat.PVRTC_RGB4, PVRTC_4BPP],
  [TextureFormat.PVRTC_RGBA4, PVRTC_4BPP],
  [TextureFormat.ETC_RGB4, block4x4(decode_etc1, 8)],
  [TextureFormat.ETC_RGB4_3DS, block4x4(decode_etc1, 8)],
  [TextureFormat.ATC_RGB4, block4x4(decode_atc_rgb4, 8)],
  [TextureFormat.ATC_RGBA8, block4x4(decode_atc_rgba8, 16)],
  [TextureFormat.EAC_R, block4x4(decode_eacr, 8)],
  [TextureFormat.EAC_R_SIGNED, block4x4(decode_eacr_signed, 8)],
  [TextureFormat.EAC_RG, block4x4(decode_eacrg, 16)],
  [TextureFormat.EAC_RG_SIGNED, block4x4(decode_eacrg_signed, 16)],
  [TextureFormat.ETC2_RGB, block4x4(decode_etc2, 8)],
  [TextureFormat.ETC2_RGBA1, block4x4(decode_etc2a1, 8)],
  [TextureFormat.ETC2_RGBA8, block4x4(decode_etc2a8, 16)],
  [TextureFormat.ETC_RGBA8_3DS, block4x4(decode_etc2a8, 16)],
  [TextureFormat.ASTC_RGB_4x4, astc(4)],
  [TextureFormat.ASTC_RGB_5x5, astc(5)],
  [TextureFormat.ASTC_RGB_6x6, astc(6)],
  [TextureFormat.ASTC_RGB_8x8, astc(8)],
  [TextureFormat.ASTC_RGB_10x10, astc(10)],
  [TextureFormat.ASTC_RGB_12x12, astc(12)],
  [TextureFormat.ASTC_RGBA_4x4, astc(4)],
  [TextureFormat.ASTC_RGBA_5x5, astc(5)],
  [TextureFormat.ASTC_RGBA_6x6, astc(6)],
  [TextureFormat.ASTC_RGBA_8x8, astc(8)],
  [TextureFormat.ASTC_RGBA_10x10, astc(10)],
  [TextureFormat.ASTC_RGBA_12x12, astc(12)],
  [TextureFormat.ASTC_HDR_4x4, astc(4)],
  [TextureFormat.ASTC_HDR_5x5, astc(5)],
  [TextureFormat.ASTC_HDR_6x6, astc(6)],
  [TextureFormat.ASTC_HDR_8x8, astc(8)],
  [TextureFormat.ASTC_HDR_10x10, astc(10)],
  [TextureFormat.ASTC_HDR_12x12, astc(12)]
]);
var CRUNCHED = /* @__PURE__ */ new Map([
  [TextureFormat.DXT1Crunched, TextureFormat.DXT1],
  [TextureFormat.DXT5Crunched, TextureFormat.DXT5],
  [TextureFormat.ETC_RGB4Crunched, TextureFormat.ETC_RGB4],
  [TextureFormat.ETC2_RGBA8Crunched, TextureFormat.ETC2_RGBA8]
]);
var FORMAT_NAMES = new Map(Object.entries(TextureFormat).map(([name, value]) => [value, name]));
var NOT_INITIALIZED = "decodeTexture2D: the texture decoder is not initialized - call `await initTexture()` once before decoding";
var initialized = false;
async function initTexture(options) {
  await initialize(options);
  initialized = true;
}
async function decodeTexture2D(texture2, options = {}) {
  checkInput(texture2);
  const { crunch, mip } = checkOptions(texture2.m_TextureFormat, options);
  if (!initialized)
    throw new Error(NOT_INITIALIZED);
  const { m_Width: width, m_Height: height, m_TextureFormat: format } = texture2;
  if (!Number.isInteger(width) || width < 0 || !Number.isInteger(height) || height < 0) {
    throw new CorruptError(`texture size ${width} x ${height} is not a non-negative integer size`);
  }
  const mipCount = mipCountOf(texture2);
  if (mip > 0 && mip >= mipCount) {
    throw new RangeError(`decodeTexture2D: options.mip is ${mip}, but the texture has ${mipCount} mip level${mipCount === 1 ? "" : "s"}`);
  }
  if (width === 0 || height === 0) {
    if (!BLOCK.has(CRUNCHED.get(format) ?? format))
      plain(texture2.imageData, width, height, format);
    return { data: new Uint8Array(0), width: side(width, mip), height: side(height, mip) };
  }
  const platform = texture2.platform ?? BuildTarget.UnknownPlatform;
  refuseTiledPlatform(platform);
  if (mip > 0)
    refuseLevel(format, platform);
  const data = xbox360Swap(texture2.imageData, platform, format);
  const layout = mip > 0 ? void 0 : switchLayout(platform, texture2.m_PlatformBlob, format, width, height);
  let image;
  if (mip > 0) {
    image = await decodeLevel(texture2, format, data, width, height, mip);
  } else if (layout === void 0) {
    image = await decodeLinear(texture2, crunch, format, data, width, height);
  } else {
    const { paddedWidth, paddedHeight } = layout;
    const linear = deswizzle(data, layout);
    const padded = await decodeLinear(texture2, crunch, layout.format, linear, paddedWidth, paddedHeight);
    image = crop$1(padded, width, height);
  }
  flipRows$1(image);
  return image;
}
async function decodeLinear(texture2, crunch, format, data, width, height) {
  const unpackedFormat = CRUNCHED.get(format);
  const codec = BLOCK.get(unpackedFormat ?? format);
  if (codec === void 0)
    return plain(data, width, height, format);
  const blocks = unpackedFormat === void 0 ? data : await unpack$1(texture2, crunch);
  const need = Math.ceil(width / codec.blockWidth) * Math.ceil(height / codec.blockHeight) * codec.blockBytes;
  if (blocks.length < need) {
    throw new CorruptError(`${describe(format)} image data${unpackedFormat === void 0 ? "" : " (unpacked)"} is ${blocks.length} bytes, ${width} x ${height} needs ${need}`);
  }
  const out = await codec.decode(blocks.subarray(0, need), width, height);
  if (out === null || out.length !== width * height * 4) {
    throw new CorruptError(`texture2ddecoder-wasm could not decode ${describe(format)} at ${width} x ${height} (${out === null ? "no output" : `${out.length} bytes out`})`);
  }
  for (let i = 0; i < out.length; i += 4) {
    const b = out[i];
    out[i] = out[i + 2];
    out[i + 2] = b;
  }
  return { data: out, width, height };
}
async function decodeLevel(texture2, format, data, width, height, mip) {
  let offset = 0;
  for (let n2 = 0; n2 < mip; n2++)
    offset += levelLayout(format, width, height, n2).bytes;
  const level = levelLayout(format, width, height, mip);
  const end = offset + level.bytes;
  if (data.length < end) {
    throw new CorruptError(`${describe(format)} image data is ${data.length} bytes, mip level ${mip} (${level.width} x ${level.height}) of ${width} x ${height} ends at byte ${end}`);
  }
  const stored = await decodeLinear(texture2, void 0, format, data.subarray(offset, end), level.storedWidth, level.storedHeight);
  return crop$1(stored, level.width, level.height);
}
function levelLayout(format, width, height, n2) {
  const w = side(width, n2);
  const h = side(height, n2);
  const codec = BLOCK.get(format);
  if (codec === void 0) {
    const bpp = BYTES_PER_PIXEL.get(format);
    if (bpp === void 0)
      throw noDecoder(format);
    return { width: w, height: h, storedWidth: w, storedHeight: h, bytes: w * h * bpp };
  }
  const pvrtc = codec === PVRTC_2BPP || codec === PVRTC_4BPP;
  const storedWidth = pvrtc ? Math.max(w, 2 * codec.blockWidth) : w;
  const storedHeight = pvrtc ? Math.max(h, 2 * codec.blockHeight) : h;
  const bytes = Math.ceil(storedWidth / codec.blockWidth) * Math.ceil(storedHeight / codec.blockHeight) * codec.blockBytes;
  return { width: w, height: h, storedWidth, storedHeight, bytes };
}
function side(size, n2) {
  return size === 0 ? 0 : Math.max(1, Math.floor(size / 2 ** n2));
}
function mipCountOf(texture2) {
  if (typeof texture2.m_MipCount === "number")
    return texture2.m_MipCount;
  return texture2.m_MipMap === true ? Math.floor(Math.log2(Math.max(texture2.m_Width, texture2.m_Height, 1))) + 1 : 1;
}
function refuseLevel(format, platform) {
  if (CRUNCHED.has(format)) {
    throw new UnsupportedError("texture format", format, `${describe(format)}: only mip level 0 unpacks, the Crunch decoder has no other level`);
  }
  if (platform === BuildTarget.Switch || platform === BuildTarget.XBOX360) {
    throw new UnsupportedError("texture platform", platform, `mip levels past the first of a ${platform === BuildTarget.Switch ? "Switch" : "Xbox 360"} texture: no upstream reads their console layout`);
  }
}
function crop$1(image, width, height) {
  if (image.width === width && image.height === height)
    return image;
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = y * image.width * 4;
    out.set(image.data.subarray(from, from + width * 4), y * width * 4);
  }
  return { data: out, width, height };
}
function flipRows$1({ data, width, height }) {
  const stride = width * 4;
  const row = new Uint8Array(stride);
  for (let top = 0, bottom = height - 1; top < bottom; top++, bottom--) {
    const a = top * stride;
    const b = bottom * stride;
    row.set(data.subarray(a, a + stride));
    data.copyWithin(a, b, b + stride);
    data.set(row, b);
  }
}
function checkInput(texture2) {
  if (typeof texture2 !== "object" || texture2 === null) {
    throw new TypeError(`decodeTexture2D: expected a Texture2D object, got ${texture2}`);
  }
  const input = texture2;
  const problems = ["m_Width", "m_Height", "m_TextureFormat"].filter((key) => typeof input[key] !== "number").map((key) => `${key} must be a number (${got(input[key])})`);
  if (!(input.imageData instanceof Uint8Array)) {
    problems.push(`imageData must be a Uint8Array (${got(input.imageData)})`);
  }
  if (input.platform !== void 0 && typeof input.platform !== "number") {
    problems.push(`platform must be a number (${got(input.platform)})`);
  }
  if (input.m_PlatformBlob !== void 0 && !(input.m_PlatformBlob instanceof Uint8Array)) {
    problems.push(`m_PlatformBlob must be a Uint8Array (${got(input.m_PlatformBlob)})`);
  }
  if (problems.length > 0) {
    throw new TypeError(`decodeTexture2D: not a Texture2D with image data: ${problems.join(", ")}`);
  }
}
function checkOptions(format, options) {
  if (typeof options !== "object" || options === null) {
    throw new TypeError(`decodeTexture2D: options must be an object (${got(options)})`);
  }
  const { crunch, mip = 0 } = options;
  if (typeof mip !== "number") {
    throw new TypeError(`decodeTexture2D: options.mip must be a number (${got(mip)})`);
  }
  if (!Number.isInteger(mip) || mip < 0) {
    throw new RangeError(`decodeTexture2D: options.mip must be a whole number from 0 (${mip})`);
  }
  if (crunch === void 0)
    return { crunch: void 0, mip };
  if (crunch !== "unity" && crunch !== "original") {
    throw new TypeError(`decodeTexture2D: options.crunch must be "unity" or "original" (${typeof crunch === "string" ? JSON.stringify(crunch) : got(crunch)})`);
  }
  if (crunch === "original" && UNITY_ONLY_CRUNCH.has(format)) {
    throw new UnsupportedError("texture format", format, `${describe(format)} exists only in Unity's Crunch, not the original one options.crunch names`);
  }
  return { crunch, mip };
}
function got(value) {
  if (value === void 0 || value === null)
    return "missing";
  if (typeof value !== "object")
    return typeof value;
  return value.constructor?.name ?? "object";
}
function plain(data, width, height, format) {
  try {
    return convertPlain(data, width, height, format);
  } catch (error) {
    if (error instanceof UnsupportedError && error.kind === "texture format")
      throw noDecoder(format);
    throw error;
  }
}
function noDecoder(format) {
  const name = FORMAT_NAMES.get(format) ?? "unknown";
  return new UnsupportedError("texture format", format, `${name}: no decoder for it`);
}
async function unpack$1(texture2, crunch) {
  const format = texture2.m_TextureFormat;
  const unity = crunch === void 0 ? UNITY_ONLY_CRUNCH.has(format) || // Unity 2017.3+, see decodeTexture2D.
  texture2.m_DownscaleFallback !== void 0 || texture2.m_IsAlphaChannelOptional !== void 0 : crunch === "unity";
  const out = await (unity ? unpack_unity_crunch : unpack_crunch)(texture2.imageData);
  if (out === null) {
    throw new CorruptError(`${describe(format)} image data (${texture2.imageData.length} bytes) does not unpack as ${unity ? "Unity's" : "the original (pre-2017.3)"} Crunch`);
  }
  return out;
}
var UNITY_ONLY_CRUNCH = /* @__PURE__ */ new Set([
  TextureFormat.ETC_RGB4Crunched,
  TextureFormat.ETC2_RGBA8Crunched
]);
function describe(format) {
  const name = FORMAT_NAMES.get(format);
  return name === void 0 ? String(format) : `${name} (${format})`;
}
var f32$1 = Math.fround;
var EPSILON2 = 1e-8;
function resizeCrop(image, toWidth, toHeight, x, y, width, height) {
  const columns = kernels(image.width, toWidth, x, width);
  const rows = kernels(image.height, toHeight, y, height);
  const first = Math.min(...rows.map((k) => k.start));
  const last = Math.max(...rows.map((k) => k.start + k.weights.length));
  const stride = width * 4;
  const pass = new Float32Array((last - first) * stride);
  for (let row = first; row < last; row++) {
    const source = premultiplied(image, image.height - 1 - row);
    const at = (row - first) * stride;
    for (let col = 0; col < width; col++) {
      const { start, weights } = columns[col];
      convolve(source, start * 4, 4, weights, pass, at + col * 4);
    }
  }
  const out = new Uint8Array(width * height * 4);
  const sum = new Float32Array(4);
  for (let row = 0; row < height; row++) {
    const { start, weights } = rows[row];
    for (let col = 0; col < width; col++) {
      convolve(pass, (start - first) * stride + col * 4, stride, weights, sum, 0);
      const alpha = sum[3];
      const at = (row * width + col) * 4;
      for (let c = 0; c < 3; c++)
        out[at + c] = toByte(f32$1(sum[c] / alpha));
      out[at + 3] = toByte(alpha);
    }
  }
  return { data: out, width, height };
}
function premultiplied({ data, width }, row) {
  const out = new Float32Array(width * 4);
  const from = row * width * 4;
  for (let at = 0; at < out.length; at += 4) {
    const alpha = f32$1(data[from + at + 3] / 255);
    for (let c = 0; c < 3; c++)
      out[at + c] = f32$1(f32$1(data[from + at + c] / 255) * alpha);
    out[at + 3] = alpha;
  }
  return out;
}
function convolve(values, from, stride, weights, out, to) {
  for (let c = 0; c < 4; c++) {
    let sum = 0;
    for (let k = 0, at = from + c; k < weights.length; k++, at += stride) {
      sum = f32$1(sum + f32$1(values[at] * weights[k]));
    }
    out[to + c] = sum;
  }
}
function toByte(value) {
  const half = f32$1(f32$1(value * 255) + 0.5);
  if (!(half > 0))
    return 0;
  return half >= 255 ? 255 : Math.trunc(half);
}
function roundHalfEven(value) {
  const up = Math.round(value);
  return up - value === 0.5 && up % 2 !== 0 ? up - 1 : up;
}
function ceilTolerant(value) {
  const nearest = roundHalfEven(value);
  return Math.abs(value - nearest) < EPSILON2 ? nearest : Math.ceil(value);
}
function floorTolerant(value) {
  const nearest = roundHalfEven(value);
  return Math.abs(value - nearest) < EPSILON2 ? nearest : Math.floor(value);
}
function bicubic(distance) {
  const x = Math.abs(distance);
  if (x <= 1)
    return f32$1(f32$1(f32$1(f32$1(f32$1(1.5 * x) - 2.5) * x) * x) + 1);
  if (x < 2)
    return f32$1(f32$1(f32$1(f32$1(f32$1(f32$1(-0.5 * x) + 2.5) * x) - 4) * x) + 2);
  return 0;
}
function kernels(from, to, first, count2) {
  const ratio = from / to;
  const scale = Math.max(ratio, 1);
  const radius = ceilTolerant(scale * 2);
  const out = [];
  for (let i = first; i < first + count2; i++) {
    const c = (i + 0.5) * ratio - 0.5;
    const start = Math.max(ceilTolerant(c - radius), 0);
    const end = Math.min(floorTolerant(c + radius), from - 1);
    const values = [];
    let sum = 0;
    for (let j = start; j <= end; j++) {
      const value = bicubic(f32$1((j - c) / scale));
      sum += value;
      values.push(value);
    }
    out.push({ start, weights: Float32Array.from(values, (v) => sum > 0 ? v / sum : v) });
  }
  return out;
}
function isPacked(sprite) {
  return sprite?.type === "PackedSprite";
}
async function decodeSprite(sprite, env, options = {}) {
  const source = locateSprite(sprite, env, options.preferMasterAtlas === true);
  let image = await decodeTextureObject(source.texture, options.decodedTextures);
  if (source.alphaTexture) {
    const alpha = await decodeTextureObject(source.alphaTexture, options.decodedTextures);
    image = mergeAlpha(image, alpha, source.what);
  }
  const tight = options.tightMesh === true;
  return cutSprite(image, source.sprite, source.rect, source.version, tight);
}
function locateSprite(obj, env, preferMasterAtlas = false) {
  if (isPacked(obj))
    return locatePacked(obj, env);
  if (obj?.type !== ClassID.Sprite) {
    throw new TypeError(`decodeSprite: expected the ObjectReader of a Sprite (class ${ClassID.Sprite}) or a PackedSprite, got ${obj?.type === void 0 ? String(obj) : `class ${obj.type}`}`);
  }
  const sprite = obj.read();
  const what = `sprite "${sprite.m_Name}" (path id ${obj.pathId})`;
  const { version } = obj;
  const atlasPointer = sprite.m_SpriteAtlas;
  const atlas = atlasPointer ? env.resolve(atlasPointer, obj) : void 0;
  if (atlasPointer && atlas?.status === "found") {
    const ownAtlas = resolveOrThrow(env, atlasPointer, obj, `${what}'s atlas`, ClassID.SpriteAtlas);
    const atlasObj = preferMasterAtlas && ownAtlas.read().m_IsVariant && masterAtlases(env).get(obj) || ownAtlas;
    const data = atlasObj.read();
    if (!data.m_PackedSprites) {
      throw new UnsupportedError("Unity version", atlasObj.unityVersion, `${what}: a Sprite object packed into a 6000.6 SpriteAtlas is not supported; the atlas' own packed sprites are (packedSprites)`);
    }
    const key = sprite.m_RenderDataKey;
    const entry = key && data.m_RenderDataMap.find(([k]) => sameKey(k, key))?.[1];
    if (!entry) {
      throw new CorruptError(`${what}: its atlas "${data.m_Name}" (path id ${atlasObj.pathId}) has no render data for its m_RenderDataKey`);
    }
    const texture3 = findTexture(env, entry.texture, atlasObj, `${what}'s atlas texture`);
    const alphaTexture2 = findAlphaTexture(env, entry.alphaTexture, atlasObj, `${what}'s atlas alpha texture`);
    return { sprite, rect: entry, texture: texture3, alphaTexture: alphaTexture2, atlas: data, version, what };
  }
  const rd = sprite.m_RD;
  if (rd.texture.m_PathID === 0n && atlasPointer && atlas && atlas.status !== "null") {
    resolveOrThrow(env, atlasPointer, obj, `${what}'s atlas, which holds its texture,`);
  }
  const texture2 = findTexture(env, rd.texture, obj, `${what}'s texture`);
  const alphaTexture = findAlphaTexture(env, rd.alphaTexture, obj, `${what}'s alpha texture`);
  return { sprite, rect: rd, texture: texture2, alphaTexture, atlas: void 0, version, what };
}
function locatePacked(packed, env) {
  const atlasObj = packed.atlas.reader;
  if (atlasObj.type !== ClassID.SpriteAtlas) {
    throw new CorruptError(`a PackedSprite's atlas (path id ${atlasObj.pathId}) is class ${atlasObj.type}, not ${ClassID.SpriteAtlas}`);
  }
  const data = atlasObj.read();
  const what = `packed sprite "${packed.name}" of atlas "${data.m_Name}" (path id ${atlasObj.pathId})`;
  const entry = data.m_RenderDataMap[packed.index]?.[1];
  const instance = entry?.["*spriteInstanceData"];
  if (!entry || !instance) {
    throw new CorruptError(`${what}: the atlas has no packed sprite at renderDataMap index ${packed.index} (${data.m_RenderDataMap.length} entries)`);
  }
  const sprite = {
    m_Name: instance.spriteName,
    m_Rect: instance.rect,
    m_Pivot: instance.pivot,
    m_Border: instance.border,
    m_PixelsToUnits: instance.pixelsToUnits,
    m_RD: {
      m_SubMeshes: instance.m_SubMeshes,
      m_IndexBuffer: instance.m_IndexBuffer,
      m_VertexData: instance.m_VertexData,
      m_IndexFormat: instance.m_IndexFormat
    }
  };
  const texture2 = findTexture(env, entry.texture, atlasObj, `${what}'s texture`);
  const alphaWhat = `${what}'s alpha texture`;
  const alphaTexture = findAlphaTexture(env, entry.alphaTexture, atlasObj, alphaWhat);
  const { version } = atlasObj;
  return { sprite, rect: entry, texture: texture2, alphaTexture, atlas: data, version, what };
}
var masterAtlasesByEnv = /* @__PURE__ */ new WeakMap();
function masterAtlases(env) {
  let moved = masterAtlasesByEnv.get(env);
  if (moved)
    return moved;
  moved = /* @__PURE__ */ new Map();
  const isVariant = /* @__PURE__ */ new Map();
  const variant = (atlas) => {
    let v = isVariant.get(atlas);
    if (v === void 0)
      isVariant.set(atlas, v = atlas.read().m_IsVariant);
    return v;
  };
  for (const atlas of env.objects) {
    if (atlas.type !== ClassID.SpriteAtlas)
      continue;
    const data = atlas.read();
    if (!data.m_PackedSprites || data.m_RenderDataMap.length === 0)
      continue;
    for (const pointer of data.m_PackedSprites) {
      const found = env.resolve(pointer, atlas);
      if (found.status !== "found" || found.object.type !== ClassID.Sprite)
        continue;
      const sprite = found.object;
      let current = moved.get(sprite);
      if (!current) {
        const own = sprite.read().m_SpriteAtlas;
        const resolved = own && env.resolve(own, sprite);
        if (resolved?.status !== "found" || resolved.object.type !== ClassID.SpriteAtlas)
          continue;
        current = resolved.object;
      }
      if (variant(current))
        moved.set(sprite, atlas);
    }
  }
  masterAtlasesByEnv.set(env, moved);
  return moved;
}
function findTexture(env, pointer, from, what) {
  return resolveOrThrow(env, pointer, from, what, ClassID.Texture2D);
}
function findAlphaTexture(env, pointer, from, what) {
  return pointer && pointer.m_PathID !== 0n ? findTexture(env, pointer, from, what) : void 0;
}
function mergeAlpha(image, alpha, what) {
  const { width, height } = image;
  if (alpha.width !== width || alpha.height !== height) {
    throw new UnsupportedError("sprite alpha texture size", `${alpha.width} x ${alpha.height}`, `${what}'s texture is ${width} x ${height}; its alpha texture is merged pixel for pixel, and resampling it is not implemented`);
  }
  const data = new Uint8Array(image.data);
  for (let i = 3; i < data.length; i += 4)
    data[i] = alpha.data[i - 3];
  return { data, width, height };
}
function sameKey(a, b) {
  const [guidA, idA] = a;
  const [guidB, idB] = b;
  if (idA !== idB)
    return false;
  for (let i = 0; i < 4; i++)
    if (guidA[`data[${i}]`] !== guidB[`data[${i}]`])
      return false;
  return true;
}
var f32 = Math.fround;
function cutSprite(image, sprite, rect, version, tightMesh) {
  const { textureRect: tr, settingsRaw } = rect;
  const size = scaledSize(rect, image.width, image.height);
  const { x, y, width, height } = cutRect(tr, size.width, size.height);
  let out = size.width === image.width && size.height === image.height ? crop(image, x, y, width, height) : resizeCrop(image, size.width, size.height, x, y, width, height);
  if ((settingsRaw & 1) === 1)
    out = unpack(out, settingsRaw >> 2 & 15);
  if (tightMesh && (settingsRaw >> 1 & 1) === 0) {
    const mask = meshMask(sprite, rect, version, out.width, out.height);
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 0 || out.data[i * 4 + 3] === 0)
        out.data.fill(0, i * 4, i * 4 + 4);
    }
  }
  return flipRows(out);
}
function scaledSize(rect, width, height) {
  const multiplier = rect.downscaleMultiplier ?? 0;
  if (!(multiplier > 0) || multiplier === 1)
    return { width, height };
  const scaled = {
    width: Math.trunc(f32(width / multiplier)),
    height: Math.trunc(f32(height / multiplier))
  };
  const { width: w, height: h } = scaled;
  if (!(w >= 1 && h >= 1 && Math.max(w, h) < 2 ** 31)) {
    throw new CorruptError(`sprite downscaleMultiplier ${multiplier} resizes its ${width} x ${height} texture to ${w} x ${h}`);
  }
  return scaled;
}
function cutRect(tr, textureWidth, textureHeight) {
  const x = Math.floor(tr.x);
  const y = Math.floor(tr.y);
  const right = Math.min(Math.ceil(f32(tr.x + tr.width)), textureWidth);
  const top = Math.min(Math.ceil(f32(tr.y + tr.height)), textureHeight);
  const width = right - x;
  const height = top - y;
  if (!(x >= 0 && y >= 0 && width > 0 && height > 0)) {
    throw new CorruptError(`sprite textureRect (${tr.x}, ${tr.y}) ${tr.width} x ${tr.height} does not lie in its ${textureWidth} x ${textureHeight} texture`);
  }
  return { x, y, width, height };
}
function crop(image, x, y, width, height) {
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((image.height - 1 - (y + row)) * image.width + x) * 4;
    data.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { data, width, height };
}
function unpack(image, rotation) {
  const { data, width, height } = image;
  const out = new Uint8Array(data.length);
  const copy = (to, fromX, fromY) => out.set(data.subarray((fromY * width + fromX) * 4, (fromY * width + fromX) * 4 + 4), to * 4);
  switch (rotation) {
    case SpritePackingRotation.None:
      return image;
    case SpritePackingRotation.FlipHorizontal:
    case SpritePackingRotation.FlipVertical:
    case SpritePackingRotation.Rotate180: {
      const flipX = rotation !== SpritePackingRotation.FlipVertical;
      const flipY = rotation !== SpritePackingRotation.FlipHorizontal;
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          copy(row * width + col, flipX ? width - 1 - col : col, flipY ? height - 1 - row : row);
        }
      }
      return { data: out, width, height };
    }
    case SpritePackingRotation.Rotate90:
      for (let row = 0; row < width; row++) {
        for (let col = 0; col < height; col++)
          copy(row * height + col, width - 1 - row, col);
      }
      return { data: out, width: height, height: width };
    default:
      throw new UnsupportedError("sprite packing rotation", rotation, "SpritePackingRotation defines 0 to 4");
  }
}
function flipRows({ data, width, height }) {
  const out = new Uint8Array(data.length);
  const stride = width * 4;
  for (let row = 0; row < height; row++) {
    out.set(data.subarray(row * stride, row * stride + stride), (height - 1 - row) * stride);
  }
  return { data: out, width, height };
}
function meshMask(sprite, rect, version, width, height) {
  const scale = sprite.m_PixelsToUnits;
  const pivot = sprite.m_Pivot ?? { x: 0.5, y: 0.5 };
  const dx = f32(f32(sprite.m_Rect.width * pivot.x) - rect.textureRectOffset.x);
  const dy = f32(f32(sprite.m_Rect.height * pivot.y) - rect.textureRectOffset.y);
  const mask = new Uint8Array(width * height);
  for (const triangle of meshTriangles(sprite, version)) {
    const moved = triangle.map(([x, y]) => [f32(f32(x * scale) + dx), f32(f32(y * scale) + dy)]);
    fillTriangle(mask, width, height, moved);
  }
  return mask;
}
function meshTriangles(sprite, version) {
  const rd = sprite.m_RD;
  const triangles = [];
  if (rd.vertices && rd.indices) {
    const { vertices, indices } = rd;
    for (let i = 0; i + 2 < indices.length; i += 3) {
      triangles.push([indices[i], indices[i + 1], indices[i + 2]].map((index) => {
        const vertex = vertices[index];
        if (!vertex)
          throw new CorruptError(`sprite mesh index ${index} is past its vertices`);
        return [vertex.pos.x, vertex.pos.y];
      }));
    }
    return triangles;
  }
  const vd = rd.m_VertexData;
  const channel = vd?.m_Channels[0];
  if (!vd || !channel || !rd.m_SubMeshes || !rd.m_IndexBuffer) {
    throw new CorruptError("sprite has no mesh: m_RD has neither vertices nor m_VertexData");
  }
  if (channel.format !== 0) {
    throw new UnsupportedError("sprite vertex format", channel.format, "upstream reads sprite positions as 32-bit floats only");
  }
  const indexFormat = rd.m_IndexFormat ?? 0;
  if (indexFormat !== 0) {
    throw new UnsupportedError("sprite index format", indexFormat, "sprite mesh indices are read as UInt16 (IndexFormat 0) only");
  }
  const stream = streamLayout(vd.m_Channels, vd.m_VertexCount, version)[channel.stream];
  const vertexData2 = view(vd.m_DataSize);
  const indexData = view(rd.m_IndexBuffer);
  for (const subMesh2 of rd.m_SubMeshes) {
    const vertices = [];
    for (let v = 0; v < subMesh2.vertexCount; v++) {
      const at = stream.offset + (subMesh2.firstVertex + v) * stream.stride + channel.offset;
      if (at + 12 > vertexData2.byteLength) {
        throw new CorruptError(`sprite vertex ${subMesh2.firstVertex + v} at byte ${at} runs past the ${vertexData2.byteLength} bytes of m_DataSize`);
      }
      vertices.push([vertexData2.getFloat32(at, true), vertexData2.getFloat32(at + 4, true)]);
    }
    const count2 = Math.floor(subMesh2.indexCount / 3);
    if (subMesh2.firstByte + count2 * 6 > indexData.byteLength) {
      throw new CorruptError(`sprite sub-mesh indices ${subMesh2.firstByte}+${count2 * 6} run past the ${indexData.byteLength} bytes of m_IndexBuffer`);
    }
    for (let t2 = 0; t2 < count2; t2++) {
      const triangle = [];
      for (let k = 0; k < 3; k++) {
        const index = indexData.getUint16(subMesh2.firstByte + (t2 * 3 + k) * 2, true);
        const vertex = vertices[index - subMesh2.firstVertex];
        if (!vertex) {
          throw new CorruptError(`sprite mesh index ${index} is outside its sub-mesh's vertices ${subMesh2.firstVertex}..${subMesh2.firstVertex + subMesh2.vertexCount - 1}`);
        }
        triangle.push(vertex);
      }
      triangles.push(triangle);
    }
  }
  return triangles;
}
function view(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
function streamLayout(channels, vertexCount, version) {
  const count2 = Math.max(...channels.map((c) => c.stream)) + 1;
  const streams = [];
  let offset = 0;
  for (let s = 0; s < count2; s++) {
    let stride = 0;
    for (const channel of channels) {
      const dimension = channel.dimension & 15;
      if (channel.stream === s && dimension > 0) {
        stride += dimension * vertexFormatSize(channel.format, version);
      }
    }
    streams.push({ offset, stride });
    offset = Math.ceil((offset + vertexCount * stride) / 16) * 16;
  }
  return streams;
}
function vertexFormatSize(format, [major]) {
  const sizes = major < 2017 ? [4, 2, 1, 1, 4] : major < 2019 ? [4, 2, 1, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4] : [4, 2, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4];
  const size = sizes[format];
  if (size === void 0) {
    throw new UnsupportedError("sprite vertex format", format, `not a vertex format of Unity ${major}`);
  }
  return size;
}
function fillTriangle(mask, width, height, corners) {
  let [a, b, c] = corners;
  if (near(a, c) || collinear(a, b, c) || collinear(b, c, a))
    return;
  let sum = 0;
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    sum = f32(sum + f32(f32(p[0] * q[1]) - f32(q[0] * p[1])));
  }
  if (sum < 0)
    [b, c] = [c, b];
  const ring = [a, b, c].map(([x, y]) => [x, snap(y)]);
  const edges = scanEdges(ring);
  const xs = [a[0], b[0], c[0]];
  const ys = [a[1], b[1], c[1]];
  const left = Math.max(Math.floor(Math.min(...xs)), 0);
  const right = Math.min(Math.ceil(Math.max(...xs)), width);
  const bottom = Math.max(Math.floor(Math.min(...ys)), 0);
  const top = Math.min(Math.ceil(Math.max(...ys)), height);
  const span = right - left;
  if (span <= 0 || edges.length === 0)
    return;
  const coverage = new Float32Array(span);
  for (let row = bottom; row < top; row++) {
    coverage.fill(0);
    for (let sub = 0; sub < 8; sub++) {
      const y = row + sub / 8;
      const hits = [];
      for (const edge of edges) {
        if (y < edge.y0 || y > edge.y1)
          continue;
        const x = f32(f32(edge.p * y) + edge.q);
        const times = y === edge.y0 ? edge.emit0 : y === edge.y1 ? edge.emit1 : 1;
        for (let t2 = 0; t2 < times; t2++)
          hits.push(x);
      }
      hits.sort((m, n2) => m - n2);
      for (let h = 0; h + 1 < hits.length; h += 2) {
        addSpan(coverage, hits[h] - left, hits[h + 1] - left);
      }
    }
    for (let i = 0; i < span; i++)
      if (coverage[i] >= 0.5)
        mask[row * width + left + i] = 1;
  }
}
function addSpan(coverage, spanStart, spanEnd) {
  const start = f32(spanStart);
  const end = f32(spanEnd);
  const startX = Math.floor(start);
  const endX = Math.floor(end);
  if (startX >= 0 && startX < coverage.length) {
    coverage[startX] = f32(coverage[startX] + f32(startX + 1 - start) / 8);
  }
  if (endX >= 0 && endX < coverage.length) {
    coverage[endX] = f32(coverage[endX] + f32(end - endX) / 8);
  }
  for (let x = Math.max(startX + 1, 0); x < Math.min(endX, coverage.length); x++) {
    coverage[x] = f32(coverage[x] + 0.125);
  }
}
function scanEdges(ring) {
  const n2 = ring.length;
  const kind = ring.map(([x, y], i) => {
    const [nx, ny] = ring[(i + 1) % n2];
    if (y === ny)
      return x < nx ? 3 : 2;
    return y < ny ? 1 : 0;
  });
  const EMITS = [
    [[0, 1], [1, 1], [2, 0], [1, 0]],
    [[1, 1], [0, 1], [1, 0], [2, 0]],
    [[0, 1], [0, 2], [0, 0], [0, 0]],
    [[0, 2], [0, 1], [0, 0], [0, 0]]
  ];
  const start = new Array(n2).fill(0);
  const end = new Array(n2).fill(0);
  for (let i = 0; i < n2; i++) {
    const before = (i + n2 - 1) % n2;
    const [emitEnd, emitStart] = EMITS[kind[before]][kind[i]];
    end[before] = emitEnd;
    start[i] = emitStart;
  }
  const edges = [];
  for (let i = 0; i < n2; i++) {
    if (kind[i] >= 2)
      continue;
    let from = ring[i];
    let to = ring[(i + 1) % n2];
    let emit0 = start[i];
    let emit1 = end[i];
    if (kind[i] === 0)
      [from, to, emit0, emit1] = [to, from, emit1, emit0];
    edges.push({ ...line(from, to), y0: from[1], y1: to[1], emit0, emit1 });
  }
  return edges;
}
function line([x0, y0], [x1, y1]) {
  const dy = f32(y1 - y0);
  const cx = f32(f32(x0 + x1) * 0.5);
  const cy = f32(f32(y0 + y1) * 0.5);
  const [ax, ay, bx, by] = [f32(x0 - cx), f32(y0 - cy), f32(x1 - cx), f32(y1 - cy)];
  const p = f32(f32(bx - ax) / dy);
  const q = f32(f32(f32(ax * by) - f32(bx * ay)) / dy);
  return { p, q: f32(q + f32(cx - f32(p * cy))) };
}
function snap(y) {
  const scaled = f32(y * 8);
  return Math.sign(scaled) * Math.round(Math.abs(scaled)) / 8;
}
function near([ax, ay], [bx, by]) {
  const limit2 = f32(0.2);
  return Math.abs(f32(ax - bx)) < limit2 && Math.abs(f32(ay - by)) < limit2;
}
function collinear([px, py], [qx, qy], [rx, ry]) {
  const cross = f32(f32(f32(qy - py) * f32(rx - qx)) - f32(f32(qx - px) * f32(ry - qy)));
  const limit2 = f32(3e-3);
  return cross > -limit2 && cross < limit2;
}
var SIGNATURE2 = [137, 80, 78, 71, 13, 10, 26, 10];
var PNG_MAX = 2147483647;
var STORED_MAX = 65535;
var ZLIB_HEADER = [120, 1];
var ADLER_MOD = 65521;
var ADLER_NMAX = 5552;
function encodePng(image) {
  const { data, width, height } = image;
  const stride = checkImage(image, "encodePng");
  const raw = height * (stride + 1);
  const blocks = Math.ceil(raw / STORED_MAX);
  const idatLength = ZLIB_HEADER.length + blocks * 5 + raw + 4;
  if (idatLength > PNG_MAX) {
    throw new RangeError(`encodePng: ${width} x ${height} needs ${idatLength} bytes of image data, more than one PNG chunk holds (${PNG_MAX})`);
  }
  return writePng(width, height, idatLength, (out, view2, start) => {
    out.set(ZLIB_HEADER, start);
    let pos = start + ZLIB_HEADER.length;
    let a = 1;
    let b = 0;
    for (let from = 0; from < raw; from += STORED_MAX) {
      const length = Math.min(STORED_MAX, raw - from);
      out[pos] = from + length === raw ? 1 : 0;
      view2.setUint16(pos + 1, length, true);
      view2.setUint16(pos + 3, ~length & 65535, true);
      pos += 5;
      copyRows(out, pos, data, stride, from, length);
      for (let i = pos, end = pos + length; i < end; ) {
        const stop = Math.min(end, i + ADLER_NMAX);
        for (; i < stop; i++) {
          a += out[i];
          b += a;
        }
        a %= ADLER_MOD;
        b %= ADLER_MOD;
      }
      pos += length;
    }
    view2.setUint32(pos, (b << 16 | a) >>> 0);
  });
}
function checkImage(image, name) {
  const { data, width, height } = image;
  if (!(data instanceof Uint8Array)) {
    const value = data;
    const got2 = typeof value === "object" && value !== null ? value.constructor?.name ?? "object" : String(value);
    throw new TypeError(`${name}: image.data must be a Uint8Array, got ${got2}`);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new TypeError(`${name}: image size ${width} x ${height} is not an integer size`);
  }
  if (width < 1 || height < 1 || width > PNG_MAX || height > PNG_MAX) {
    throw new RangeError(`${name}: image size ${width} x ${height} is outside 1 to ${PNG_MAX} pixels a side`);
  }
  const stride = width * 4;
  if (data.length !== stride * height) {
    throw new RangeError(`${name}: image data is ${data.length} bytes, ${width} x ${height} RGBA needs ${stride * height}`);
  }
  return stride;
}
function writePng(width, height, idatLength, fill) {
  const out = new Uint8Array(SIGNATURE2.length + (12 + 13) + (12 + idatLength) + 12);
  const view2 = new DataView(out.buffer);
  out.set(SIGNATURE2, 0);
  let at = SIGNATURE2.length;
  at = chunk(out, view2, at, "IHDR", 13, (start) => {
    view2.setUint32(start, width);
    view2.setUint32(start + 4, height);
    out.set([8, 6, 0, 0, 0], start + 8);
  });
  at = chunk(out, view2, at, "IDAT", idatLength, (start) => fill(out, view2, start));
  chunk(out, view2, at, "IEND", 0, () => {
  });
  return out;
}
function copyRows(out, at, data, stride, from, length) {
  const line2 = stride + 1;
  for (let offset = from, end = from + length; offset < end; ) {
    const row = Math.floor(offset / line2);
    const column = offset - row * line2;
    const stop = Math.min(end, (row + 1) * line2);
    if (column === 0) {
      offset++;
      continue;
    }
    const pixels = row * stride + column - 1;
    out.set(data.subarray(pixels, pixels + (stop - offset)), at + (offset - from));
    offset = stop;
  }
}
function chunk(out, view2, at, type, length, fill) {
  view2.setUint32(at, length);
  for (let i = 0; i < 4; i++)
    out[at + 4 + i] = type.charCodeAt(i);
  fill(at + 8);
  view2.setUint32(at + 8 + length, crc32(out, at + 4, at + 8 + length));
  return at + 12 + length;
}
var CRUNCH = /* @__PURE__ */ new Set([
  TextureFormat.DXT1Crunched,
  TextureFormat.DXT5Crunched,
  TextureFormat.ETC_RGB4Crunched,
  TextureFormat.ETC2_RGBA8Crunched
]);
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ClassID,
  ObjectReader,
  decodeSprite,
  encodePng,
  initTexture,
  load,
  readSerializedFile,
  readTexture2D
});
/*! Bundled license information:

lzma1/lib/index.js:
  (**
   * @license
   * Copyright Filip Seman
   * SPDX-License-Identifier: MIT
   *)
*/
