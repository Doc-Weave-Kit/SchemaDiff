import { compare } from '../index.js';
function reply(message) { self.postMessage(message); }
self.onmessage = ({ data }) => {
    try {
        reply({ result: compare(data.current, data.target, data.options) });
    }
    catch (e) {
        reply({ error: e instanceof Error ? e.message : String(e) });
    }
};
