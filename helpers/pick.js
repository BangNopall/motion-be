// Copy only the listed keys that are present, so request bodies cannot write other columns.
const pick = (source, keys) =>
	Object.fromEntries(
		keys.filter((key) => source && Object.hasOwn(source, key)).map((key) => [key, source[key]])
	);

module.exports = pick;
