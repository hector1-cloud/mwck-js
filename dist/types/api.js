var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import fetch from 'cross-fetch';
import { addDefaultOptions } from './interfaces';
export class MempoolApi {
    constructor(options) {
        this.options = addDefaultOptions(options);
        const networkPath = ['testnet', 'signet'].includes(this.options.network || '') ? ('/' + this.options.network) : '';
        this.baseUrl = `${this.options.secure ? 'https' : 'http'}://${this.options.hostname}${networkPath}/api`;
    }
    /**
     * Fetch address transactions from the configured REST API
     *
     * `untilTxid` and `untilHeight` can be used to limit the number of API requests:
     *
     * If either is provided, the function will only fetch as much history as necessary to find
     *  - a transaction with the given txid.
     *  - a transaction confirmed at or below the given blockheight.
     *
     * If both are provided, history will be fetched until both conditions are met.
     */
    getAddressTransactions(address, untilTxid, untilHeight) {
        return __awaiter(this, void 0, void 0, function* () {
            let allTxs = [];
            let lastTxid = null;
            let done = false;
            const limitRequests = untilTxid || (untilHeight != null);
            let foundTxid = untilTxid == null;
            let foundHeight = untilHeight == null;
            while (!done && !(limitRequests && foundTxid && foundHeight)) {
                const result = yield fetch(`${this.baseUrl}/address/${address}/txs${lastTxid ? '?after_txid=' + lastTxid : ''}`);
                const txs = yield result.json();
                if (limitRequests) {
                    if (!foundTxid && txs.findIndex(tx => tx.txid === untilTxid) >= 0) {
                        foundTxid = true;
                    }
                    const lastTx = txs.slice(-1)[0];
                    const { confirmed, block_height } = (lastTx === null || lastTx === void 0 ? void 0 : lastTx.status) || {};
                    if (!foundHeight && txs.length && confirmed && block_height != null && block_height < untilHeight) {
                        foundHeight = true;
                    }
                }
                if (txs.length === 50) {
                    lastTxid = txs[txs.length - 1].txid;
                }
                else {
                    done = true;
                }
                allTxs = allTxs.concat(txs);
            }
            return allTxs.reverse();
        });
    }
}
