var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import WebSocket from 'isomorphic-ws';
import { addDefaultOptions } from './interfaces';
export var ConnectionState;
(function (ConnectionState) {
    ConnectionState[ConnectionState["connected"] = 0] = "connected";
    ConnectionState[ConnectionState["connecting"] = 1] = "connecting";
    ConnectionState[ConnectionState["offline"] = 2] = "offline";
})(ConnectionState || (ConnectionState = {}));
export var AddressTxEvent;
(function (AddressTxEvent) {
    AddressTxEvent["removed"] = "removed";
    AddressTxEvent["mempool"] = "mempool";
    AddressTxEvent["confirmed"] = "confirmed";
})(AddressTxEvent || (AddressTxEvent = {}));
export class MempoolSocket {
    constructor(options = {}) {
        this.heartbeatTimer = null;
        this.lastResponseTime = 0;
        this.websocketState = ConnectionState.offline;
        this.ws = null;
        this.eventCallbacks = {};
        this.outQueue = [];
        this.options = addDefaultOptions(options);
        const networkPath = ['testnet', 'signet'].includes(this.options.network || '') ? ('/' + this.options.network) : '';
        this.wsUrl = `${this.options.secure ? 'wss' : 'ws'}://${this.options.hostname}${networkPath}/api/v1/ws`;
    }
    init() {
        return __awaiter(this, void 0, void 0, function* () {
            while (!this.ws || this.websocketState !== ConnectionState.connected) {
                if (this.websocketState === ConnectionState.offline) {
                    if (this.ws) {
                        this.ws.close();
                        this.ws = null;
                    }
                    return new Promise((resolve, reject) => {
                        this.websocketState = ConnectionState.connecting;
                        const connectionTimeout = setTimeout(() => { reject('websocket connection timed out'); }, 5000);
                        try {
                            this.ws = new WebSocket(this.wsUrl);
                            this.ws.onerror = (err) => {
                                this.websocketState = ConnectionState.offline;
                                if (this.eventCallbacks.error) {
                                    this.eventCallbacks['error']({ error: err });
                                }
                            };
                            this.ws.onclose = () => {
                                this.handleClose();
                            };
                            this.ws.onmessage = (msg) => {
                                this.handleResponse(msg);
                            };
                            this.ws.onopen = () => {
                                this.handleOpen();
                                clearTimeout(connectionTimeout);
                                resolve(this.ws);
                            };
                        }
                        catch (e) {
                            reject(e);
                        }
                    });
                }
                else {
                    // try again in 5 seconds
                    yield new Promise((resolve) => {
                        setTimeout(resolve, 5000);
                    });
                }
            }
            return this.ws;
        });
    }
    reconnect() {
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
            this.ws = null;
        }
        this.connect();
    }
    heartbeat() {
        if (this.websocketState === ConnectionState.offline || Date.now() - this.lastResponseTime > 180000) {
            this.websocketState = ConnectionState.offline;
            this.reconnect();
        }
        else {
            this.send({ action: 'ping' });
        }
    }
    handleOpen() {
        this.websocketState = ConnectionState.connected;
        this.lastResponseTime = Date.now();
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
        }
        this.heartbeatTimer = setInterval(() => { this.heartbeat(); }, 15000);
        while (this.outQueue.length && this.ws) {
            this.ws.send(this.outQueue.shift());
        }
        if (this.eventCallbacks.connected) {
            this.eventCallbacks.connected({});
        }
    }
    handleClose() {
        this.websocketState = ConnectionState.offline;
        if (this.eventCallbacks.disconnected) {
            this.eventCallbacks.disconnected({});
        }
    }
    handleResponse(msg) {
        this.lastResponseTime = Date.now();
        try {
            const result = JSON.parse(msg.data);
            if (result['multi-address-transactions']) {
                this.handleMultiAddressTransactions(result['multi-address-transactions']);
            }
        }
        catch (err) {
            if (this.eventCallbacks.error) {
                this.eventCallbacks['error']({ error: err });
            }
        }
    }
    handleMultiAddressTransactions(addressTransactions) {
        var _a, _b;
        for (const [address, events] of Object.entries(addressTransactions)) {
            for (const event in AddressTxEvent) {
                if (this.eventCallbacks[event]) {
                    for (const tx of events[event] || []) {
                        (_b = (_a = this.eventCallbacks)[event]) === null || _b === void 0 ? void 0 : _b.call(_a, { address, tx });
                    }
                }
            }
        }
    }
    send(data) {
        if (this.ws && this.websocketState === ConnectionState.connected) {
            this.ws.send(JSON.stringify(data));
        }
        else {
            this.outQueue.push(JSON.stringify(data));
        }
    }
    isConnected() {
        return this.websocketState === ConnectionState.connected;
    }
    connect() {
        return __awaiter(this, void 0, void 0, function* () {
            return this.init();
        });
    }
    disconnect() {
        var _a;
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
        }
        (_a = this.ws) === null || _a === void 0 ? void 0 : _a.close();
    }
    on(event, callback) {
        this.eventCallbacks[event] = callback;
    }
    off(event) {
        delete this.eventCallbacks[event];
    }
    trackAddresses(addresses) {
        return __awaiter(this, void 0, void 0, function* () {
            this.send({ 'track-addresses': addresses });
        });
    }
}
