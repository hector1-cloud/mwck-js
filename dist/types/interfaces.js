export function addDefaultOptions(options) {
    return Object.assign({ hostname: 'mempool.space', network: 'mainnet', secure: true }, options);
}
