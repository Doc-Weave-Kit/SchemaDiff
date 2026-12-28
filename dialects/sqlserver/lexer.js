export function fail(token, message, code = 'UNSUPPORTED_SYNTAX') {
    throw Object.assign(new Error(message), { token, code });
}
export function lex(source, side = 'current') {
    const tokens = [];
    let i = 0, line = 1, column = 1;
    const position = () => ({ side, line, column, offset: i, end: i });
    const advance = () => {
        const c = source[i++];
        if (c === '\r' || c === '\n') {
            if (c === '\r' && source[i] === '\n')
                i++;
            line++;
            column = 1;
        }
        else
            column++;
    };
    const word = /[\p{L}_@#][\p{L}\p{N}_@$#]*/uy;
    const number = /0[xX][a-fA-F0-9]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
    if (source.length > 4000000)
        fail({ span: position() }, 'Input exceeds 4M characters', 'LIMIT');
    while (i < source.length) {
        const span = position(), c = source[i], next = source[i + 1];
        const error = (message, code) => fail({ span }, message, code);
        if (/\s/.test(c)) {
            advance();
            continue;
        }
        if (c === '-' && next === '-') {
            while (i < source.length && !/[\r\n]/.test(source[i]))
                advance();
            continue;
        }
        if (c === '/' && next === '*') {
            advance();
            advance();
            let depth = 1;
            while (depth && i < source.length) {
                if (source.startsWith('/*', i)) {
                    depth++;
                    advance();
                }
                else if (source.startsWith('*/', i)) {
                    depth--;
                    advance();
                }
                advance();
                if (depth > 64)
                    error('Comments nested too deeply', 'LIMIT');
            }
            if (depth)
                error('Unclosed comment');
            continue;
        }
        let kind = 'symbol', value = c;
        const national = (c === 'N' || c === 'n') && next === "'";
        if (national || c === "'" || c === '[' || c === '"') {
            if (national)
                advance();
            const close = source[i] === '[' ? ']' : source[i];
            kind = close === "'" ? 'string' : 'identifier';
            advance();
            const start = i;
            while (i < source.length && (source[i] !== close || source[i + 1] === close)) {
                if (source[i] === close)
                    advance();
                advance();
            }
            if (i === source.length)
                error('Unclosed literal or identifier');
            value = source.slice(start, i).replaceAll(close + close, close);
            advance();
        }
        else {
            number.lastIndex = word.lastIndex = i;
            const match = word.exec(source) || number.exec(source);
            if (match) {
                kind = word.lastIndex ? 'word' : 'number';
                value = match[0];
                column += value.length;
                i += value.length;
            }
            else {
                if (c === '$' || c === ':' || c === '!' && next === '!' || c === '\0')
                    error('SQLCMD or invalid token', 'DIRECTIVE');
                advance();
                if (['<>', '>=', '<=', '!=', '!<', '!>', '||'].includes(c + next)) {
                    value += next;
                    advance();
                }
            }
        }
        span.end = i;
        tokens.push({ kind, value, raw: source.slice(span.offset, i), kw: kind === 'word' ? value.toUpperCase() : kind === 'symbol' ? value : null, span, endLine: line });
        if (tokens.length > 250000)
            error('Too many tokens', 'LIMIT');
    }
    return tokens;
}
export function statements(tokens) {
    const result = [];
    let part = [], depth = 0;
    const flush = () => { if (part.length)
        result.push(part); part = []; };
    const starts = ['CREATE', 'ALTER', 'DROP', 'USE', 'SELECT', 'PRINT', 'EXEC', 'EXECUTE', 'IF', 'TRUNCATE', 'DECLARE', 'INSERT', 'MERGE'];
    for (const [i, t] of tokens.entries()) {
        const k = t.kw, prev = tokens[i - 1], next = tokens[i + 1];
        if (k === 'GO' && prev?.endLine !== t.span.line) {
            if (depth || next?.span.line === t.span.line)
                fail(t, 'Only standalone GO is supported', 'BATCH');
            flush();
            continue;
        }
        if (!depth && k === ';') {
            flush();
            continue;
        }
        if (!depth && (starts.includes(k ?? '') || k === 'SET' && /^(ANSI_|QUOTED_|ARITH|CONCAT_|NUMERIC_)/.test(next?.kw ?? '')
            || ['DELETE', 'UPDATE'].includes(k ?? '') && prev?.kw !== 'ON' && part[0]?.kw !== 'MERGE')) {
            const transition = part[0]?.kw === 'ALTER' && (k === 'DROP' || k === 'ALTER') && part[1]?.kw === 'TABLE' && part.length >= 3 && next?.kw !== 'TABLE' && next?.kw !== 'INDEX';
            if (!transition)
                flush();
        }
        if (k === '(' && ++depth > 64)
            fail(t, 'Expressions nested too deeply', 'LIMIT');
        if (k === ')' && --depth < 0)
            fail(t, 'Unexpected closing parenthesis');
        part.push(t);
    }
    if (depth)
        fail(part.at(-1), 'Unclosed parentheses');
    flush();
    return result;
}
