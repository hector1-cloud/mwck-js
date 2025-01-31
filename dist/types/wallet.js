var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import { MempoolApi } from './api';
import { AddressTxEvent, MempoolSocket } from './websocket';
import { AddressTracker } from './address';
const walletEventTypes = ['addressReady', 'txAdded', 'txConfirmed', 'txRemoved', 'txEvent', 'wsConnected', 'wsDisconnected', 'wsError'];
export class MempoolWallet {
    constructor(options) {
        this.tracking = {};
        this.observerId = 0;
        this.observers = Object.fromEntries(walletEventTypes.map(event => [event, {}]));
        this.api = new MempoolApi(options);
        this.ws = new MempoolSocket(options);
        this.ws.on(AddressTxEvent.mempool, ({ address, tx }) => { this.onTransactionUnconfirmed(address, tx, true); });
        this.ws.on(AddressTxEvent.confirmed, ({ address, tx }) => { this.onTransactionConfirmed(address, tx, true); });
        this.ws.on(AddressTxEvent.removed, ({ address, tx }) => { this.onTransactionRemoved(address, tx, true); });
        this.ws.on('disconnected', () => { this.onWebsocketDisconnected(); });
        this.ws.on('connected', () => { this.onWebsocketConnected(); });
        this.ws.on('error', ({ error }) => { this.onWebsocketError(error); });
    }
    destroy() {
        this.ws.disconnect();
        this.ws.off(AddressTxEvent.mempool);
        this.ws.off(AddressTxEvent.confirmed);
        this.ws.off(AddressTxEvent.removed);
        this.ws.off('disconnected');
        this.ws.off('connected');
        this.ws.off('error');
    }
    notifyObservers(event, args) {
        Object.values(this.observers[event]).forEach(observer => observer(args));
    }
    onTransactionUnconfirmed(address, tx, fromWs = false) {
        if (tx && address && address in this.tracking) {
            this.tracking[address].addTransaction(tx, fromWs);
            this.notifyObservers('txAdded', { address, tx });
            this.notifyObservers('txEvent', { event: 'added', address, tx });
        }
    }
    onTransactionConfirmed(address, tx, fromWs = false) {
        if (tx && address && address in this.tracking) {
            const isKnown = this.tracking[address].hasTransaction(tx.txid);
            this.tracking[address].addTransaction(tx, fromWs);
            if (!isKnown) {
                this.notifyObservers('txAdded', { address, tx });
                this.notifyObservers('txEvent', { event: 'added', address, tx });
            }
            this.notifyObservers('txConfirmed', { address, tx });
            this.notifyObservers('txEvent', { event: 'confirmed', address, tx });
        }
    }
    onTransactionRemoved(address, tx, fromWs = false) {
        if (tx && address && address in this.tracking) {
            this.tracking[address].removeTransaction(tx.txid, fromWs);
            this.notifyObservers('txRemoved', { address, tx });
            this.notifyObservers('txEvent', { event: 'removed', address, tx });
        }
    }
    onWebsocketError(err) {
        return __awaiter(this, void 0, void 0, function* () {
            this.notifyObservers('wsError', { err });
            yield this.resync();
        });
    }
    onWebsocketDisconnected() {
        this.notifyObservers('wsDisconnected', {});
    }
    onWebsocketConnected() {
        return __awaiter(this, void 0, void 0, function* () {
            this.notifyObservers('wsConnected', {});
            yield this.resync();
        });
    }
    fetchAddressBacklog(address, lookBack = 1) {
        var _a, _b, _c, _d, _e;
        return __awaiter(this, void 0, void 0, function* () {
            const addressState = (_a = this.tracking[address]) === null || _a === void 0 ? void 0 : _a.getState();
            // fetch history back one block beyond the last known confirmed transaction
            const lastConfirmed = ((addressState === null || addressState === void 0 ? void 0 : addressState.transactions.slice().reverse()) || []).find(tx => { var _a; return (_a = tx.status) === null || _a === void 0 ? void 0 : _a.confirmed; });
            let lastTxid;
            let lastHeight;
            if (lastConfirmed) {
                lastTxid = lastConfirmed.txid;
                lastHeight = (((_b = lastConfirmed.status) === null || _b === void 0 ? void 0 : _b.block_height) || 1) - lookBack;
            }
            const fetchedTxids = new Set();
            const initialTransactions = yield this.api.getAddressTransactions(address, lastTxid, lastHeight);
            for (const tx of initialTransactions) {
                fetchedTxids.add(tx.txid);
            }
            // Clear transactions that were removed since our last good state
            for (const tx of (addressState === null || addressState === void 0 ? void 0 : addressState.transactions.slice().reverse()) || []) {
                // Only check as far back as our fresh data extends
                if (lastHeight && ((_c = tx.status) === null || _c === void 0 ? void 0 : _c.block_height) && ((_d = tx.status) === null || _d === void 0 ? void 0 : _d.block_height) < lastHeight) {
                    break;
                }
                if (!fetchedTxids.has(tx.txid)) {
                    this.onTransactionRemoved(address, tx);
                }
            }
            for (const tx of initialTransactions) {
                if ((_e = tx.status) === null || _e === void 0 ? void 0 : _e.confirmed) {
                    this.onTransactionConfirmed(address, tx);
                }
                else {
                    this.onTransactionUnconfirmed(address, tx);
                }
            }
            const state = yield this.tracking[address].onApiLoaded();
            // notify observers that the address is synced and ready
            this.notifyObservers('addressReady', { address, state });
        });
    }
    connect() {
        return __awaiter(this, void 0, void 0, function* () {
            yield this.ws.connect();
        });
    }
    disconnect() {
        this.ws.disconnect();
    }
    resync() {
        return __awaiter(this, void 0, void 0, function* () {
            for (const tracker of Object.values(this.tracking)) {
                tracker.onApiLoading();
            }
            this.ws.trackAddresses(Object.keys(this.tracking));
            for (const address of Object.keys(this.tracking)) {
                if (this.ws.isConnected()) {
                    yield this.fetchAddressBacklog(address);
                }
                else {
                    // connection lost, we'll try again on reconnect
                    return;
                }
            }
        });
    }
    // register a handler for an event type
    // returns an unsubscribe function
    subscribe(event, fn) {
        const oid = this.observerId++;
        this.observers[event][oid] = fn;
        return () => { delete this.observers[event][oid]; };
    }
    getAddressState(address) {
        if (this.tracking[address]) {
            return this.tracking[address].getState();
        }
        else {
            return null;
        }
    }
    getWalletState() {
        const addresses = {};
        const transactions = new Map();
        const balance = {
            total: 0,
            confirmed: 0,
            mempool: 0,
        };
        let utxos = [];
        Object.keys(this.tracking).forEach(address => {
            if (this.tracking[address]) {
                const addressState = this.tracking[address].getState();
                addresses[address] = addressState;
                balance.total += addressState.balance.total;
                balance.confirmed += addressState.balance.confirmed;
                balance.mempool += addressState.balance.mempool;
                for (const tx of addressState.transactions) {
                    transactions.set(tx.txid, tx);
                }
                utxos = utxos.concat(addressState.utxos);
            }
        });
        return {
            address: 'wallet',
            ready: Object.values(addresses).reduce((ready, address) => ready && address.ready, true),
            addresses,
            balance,
            transactions: Array.from(transactions.values()),
            utxos,
        };
    }
    restore(state) {
        return __awaiter(this, void 0, void 0, function* () {
            this.tracking = {};
            for (const address of Object.keys(state.addresses)) {
                const addressState = state.addresses[address];
                this.tracking[address] = AddressTracker.from(addressState);
            }
            yield this.resync();
        });
    }
    trackAddresses(addresses) {
        return __awaiter(this, void 0, void 0, function* () {
            addresses = addresses.filter(address => !(address in this.tracking));
            if (!addresses.length) {
                return;
            }
            for (const address of addresses) {
                this.tracking[address] = new AddressTracker(address);
            }
            if (this.ws.isConnected()) {
                this.ws.trackAddresses(Object.keys(this.tracking));
                for (const address of addresses) {
                    yield this.fetchAddressBacklog(address);
                }
            }
        });
    }
    untrackAddresses(addresses) {
        let anyDeleted = false;
        for (const address of addresses) {
            if (address in this.tracking) {
                delete this.tracking[address];
                anyDeleted = true;
            }
        }
        if (anyDeleted) {
            this.ws.trackAddresses(Object.keys(this.tracking));
        }
    }
}
