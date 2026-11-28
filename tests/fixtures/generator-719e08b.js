
// # Generator: password rules, no DOM access

const Generator = {

	// ## WebCrypto available (needs a secure context)
	available(){
		return !!(globalThis.crypto && globalThis.crypto.subtle);
	},

	// ## Hash input: version 0 is the bare keyword, 1-15 prefix the number
	hashInput(keyword, version){
		return version === 0 ? keyword : String(version) + keyword;
	},

	// ## Hash of the UTF-8 bytes of a text
	async digest(algo, text){
		const data = new TextEncoder().encode(text);
		return new Uint8Array(await crypto.subtle.digest(algo, data));
	},

	// ## Bytes -> lowercase hex
	toHex(bytes){
		return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
	},

	// ## Bytes -> one character per byte; classes cycle lower, upper, digit, symbol
	//    so any 4 consecutive characters hold all four classes
	CLASSES: ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*-_=+?"],

	toSymbols(bytes){
		return Array.from(bytes, (b, i) => {
			const chars = Generator.CLASSES[i % 4];
			return chars[b % chars.length];
		}).join("");
	},

	// ## First or last `size` characters of an output
	slice(output, size, position){
		return position === "first" ? output.slice(0, size) : output.slice(output.length - size);
	},

	// ## Confirmation field state: empty confirmation is allowed
	confirmState(keyword, confirm){
		if (confirm === "") return "empty";
		return confirm === keyword ? "match" : "mismatch";
	},

	// ## Both outputs for a keyword and version
	async derive(keyword, version, symbols){
		const input = Generator.hashInput(keyword, version);
		const encode = symbols ? Generator.toSymbols : Generator.toHex;
		return {
			sha256: encode(await Generator.digest("SHA-256", input)),
			sha512: encode(await Generator.digest("SHA-512", input)),
		};
	},
};
