#![no_std]

use core::panic::PanicInfo;

#[panic_handler]
fn panic(_info: &PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

// 4 MiB zero-initialized arena in linear memory (64 pages, well under Vibex's
// 256-page / 16 MiB hard cap; zero runtime memory.grow calls needed).
const ARENA_SIZE: usize = 4 * 1024 * 1024;
static mut ARENA: [u8; ARENA_SIZE] = [0u8; ARENA_SIZE];
static mut HEAP_POS: usize = 0;

#[unsafe(no_mangle)]
pub extern "C" fn vibex_alloc(len: i32) -> i32 {
    if len <= 0 {
        return 0;
    }
    let size = len as usize;
    unsafe {
        let aligned = (HEAP_POS + 7) & !7;
        let Some(end) = aligned.checked_add(size) else {
            return 0;
        };
        if end > ARENA_SIZE {
            return 0;
        }
        HEAP_POS = end;
        core::ptr::addr_of_mut!(ARENA).cast::<u8>().add(aligned) as i32
    }
}

struct OutBuf {
    ptr: *mut u8,
    cap: usize,
    len: usize,
    overflowed: bool,
}

impl OutBuf {
    fn alloc(cap: usize) -> Option<Self> {
        let raw = vibex_alloc(cap as i32);
        if raw <= 0 {
            return None;
        }
        Some(Self {
            ptr: raw as *mut u8,
            cap,
            len: 0,
            overflowed: false,
        })
    }

    #[inline]
    fn push_byte(&mut self, b: u8) {
        if self.len < self.cap {
            unsafe {
                *self.ptr.add(self.len) = b;
            }
            self.len += 1;
        } else {
            self.overflowed = true;
        }
    }

    #[inline]
    fn push_slice(&mut self, data: &[u8]) {
        if self.len.saturating_add(data.len()) <= self.cap {
            unsafe {
                core::ptr::copy_nonoverlapping(data.as_ptr(), self.ptr.add(self.len), data.len());
            }
            self.len += data.len();
        } else {
            self.overflowed = true;
        }
    }

    #[inline]
    fn finish_packed(&self) -> i64 {
        if self.overflowed || self.len == 0 {
            return 0;
        }
        (((self.ptr as usize as u64) << 32) | (self.len as u64)) as i64
    }
}

const MAX_CUSTOM_KEYWORDS: usize = 16;

struct GuardSettings<'a> {
    block_mode: bool,
    redact_api_keys: bool,
    redact_private_keys: bool,
    redact_phones: bool,
    redact_emails: bool,
    custom_keywords: [&'a [u8]; MAX_CUSTOM_KEYWORDS],
    custom_count: usize,
}

impl<'a> GuardSettings<'a> {
    fn defaults() -> Self {
        Self {
            block_mode: false,
            redact_api_keys: true,
            redact_private_keys: true,
            redact_phones: true,
            redact_emails: true,
            custom_keywords: [&[]; MAX_CUSTOM_KEYWORDS],
            custom_count: 0,
        }
    }
}

#[inline]
fn is_ws(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\r' | b'\n')
}

#[inline]
fn is_alnum(b: u8) -> bool {
    b.is_ascii_alphanumeric()
}

#[inline]
fn is_token_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'-'
}

#[inline]
fn is_email_local(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'%' | b'+' | b'-')
}

#[inline]
fn is_email_domain(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-')
}

/// Skips a JSON string starting at `idx` (which must point to `b'"'`), returning
/// the index immediately after the closing `b'"'`.
fn skip_json_string(data: &[u8], mut idx: usize) -> usize {
    if idx >= data.len() || data[idx] != b'"' {
        return idx;
    }
    idx += 1;
    while idx < data.len() {
        let b = data[idx];
        if b == b'\\' {
            idx = idx.saturating_add(2);
            continue;
        }
        if b == b'"' {
            return idx + 1;
        }
        idx += 1;
    }
    data.len()
}

/// Skips any JSON value starting at `idx`, returning the index immediately after it.
fn skip_json_value(data: &[u8], mut idx: usize) -> usize {
    while idx < data.len() && is_ws(data[idx]) {
        idx += 1;
    }
    if idx >= data.len() {
        return idx;
    }
    match data[idx] {
        b'"' => skip_json_string(data, idx),
        b'{' | b'[' => {
            let mut depth = 0usize;
            while idx < data.len() {
                match data[idx] {
                    b'"' => idx = skip_json_string(data, idx),
                    b'{' | b'[' => {
                        depth += 1;
                        idx += 1;
                    }
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        idx += 1;
                        if depth == 0 {
                            return idx;
                        }
                    }
                    _ => idx += 1,
                }
            }
            data.len()
        }
        _ => {
            while idx < data.len()
                && !matches!(data[idx], b',' | b'}' | b']' | b' ' | b'\t' | b'\r' | b'\n')
            {
                idx += 1;
            }
            idx
        }
    }
}

/// Finds a top-level field's `(value_start, value_end)` inside a JSON object slice.
fn find_object_field(obj: &[u8], target_key: &[u8]) -> Option<(usize, usize)> {
    let mut idx = 0usize;
    while idx < obj.len() && is_ws(obj[idx]) {
        idx += 1;
    }
    if idx >= obj.len() || obj[idx] != b'{' {
        return None;
    }
    idx += 1;

    while idx < obj.len() {
        while idx < obj.len() && (is_ws(obj[idx]) || obj[idx] == b',') {
            idx += 1;
        }
        if idx >= obj.len() || obj[idx] == b'}' {
            return None;
        }
        if obj[idx] != b'"' {
            return None;
        }
        let key_start = idx + 1;
        let key_end_quote = skip_json_string(obj, idx);
        let key_slice = if key_end_quote > key_start {
            &obj[key_start..key_end_quote - 1]
        } else {
            &[]
        };
        idx = key_end_quote;
        while idx < obj.len() && is_ws(obj[idx]) {
            idx += 1;
        }
        if idx >= obj.len() || obj[idx] != b':' {
            return None;
        }
        idx += 1;
        while idx < obj.len() && is_ws(obj[idx]) {
            idx += 1;
        }
        let val_start = idx;
        let val_end = skip_json_value(obj, val_start);
        if key_slice == target_key {
            return Some((val_start, val_end));
        }
        idx = val_end;
    }
    None
}

fn parse_bool_field(obj: &[u8], key: &[u8], default_val: bool) -> bool {
    let Some((s, e)) = find_object_field(obj, key) else {
        return default_val;
    };
    let val = &obj[s..e];
    if val == b"true" {
        true
    } else if val == b"false" {
        false
    } else {
        default_val
    }
}

fn parse_settings(envelope: &[u8]) -> GuardSettings<'_> {
    let mut cfg = GuardSettings::defaults();
    let Some((s, e)) = find_object_field(envelope, b"settings") else {
        return cfg;
    };
    let settings = &envelope[s..e];
    if let Some((ms, me)) = find_object_field(settings, b"mode") {
        let mode_val = &settings[ms..me];
        if mode_val == b"\"block\"" {
            cfg.block_mode = true;
        }
    }
    cfg.redact_api_keys = parse_bool_field(settings, b"redactApiKeys", true);
    cfg.redact_private_keys = parse_bool_field(settings, b"redactPrivateKeys", true);
    cfg.redact_phones = parse_bool_field(settings, b"redactPhones", true);
    cfg.redact_emails = parse_bool_field(settings, b"redactEmails", true);

    if let Some((ks, ke)) = find_object_field(settings, b"customKeywords") {
        let raw = &settings[ks..ke];
        // Supports either a JSON array `["KW1","KW2"]` or a comma-separated string `"KW1,KW2"`.
        if raw.first() == Some(&b'[') {
            let mut i = 1usize;
            while i < raw.len() && cfg.custom_count < MAX_CUSTOM_KEYWORDS {
                while i < raw.len() && (is_ws(raw[i]) || raw[i] == b',') {
                    i += 1;
                }
                if i >= raw.len() || raw[i] == b']' {
                    break;
                }
                if raw[i] == b'"' {
                    let end_q = skip_json_string(raw, i);
                    if end_q > i + 2 {
                        let kw = &raw[i + 1..end_q - 1];
                        if kw.len() >= 3 {
                            cfg.custom_keywords[cfg.custom_count] = kw;
                            cfg.custom_count += 1;
                        }
                    }
                    i = end_q;
                } else {
                    i = skip_json_value(raw, i);
                }
            }
        } else if raw.first() == Some(&b'"') && raw.len() > 2 {
            let inner = &raw[1..raw.len() - 1];
            let mut start = 0usize;
            while start < inner.len() && cfg.custom_count < MAX_CUSTOM_KEYWORDS {
                let mut end = start;
                while end < inner.len() && inner[end] != b',' {
                    end += 1;
                }
                let mut a = start;
                let mut b = end;
                while a < b && is_ws(inner[a]) {
                    a += 1;
                }
                while b > a && is_ws(inner[b - 1]) {
                    b -= 1;
                }
                if b - a >= 3 {
                    cfg.custom_keywords[cfg.custom_count] = &inner[a..b];
                    cfg.custom_count += 1;
                }
                start = end.saturating_add(1);
            }
        }
    }
    cfg
}

#[inline]
fn starts_with_at(hay: &[u8], pos: usize, needle: &[u8]) -> bool {
    pos.saturating_add(needle.len()) <= hay.len() && &hay[pos..pos + needle.len()] == needle
}

#[inline]
fn find_subslice(hay: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || from + needle.len() > hay.len() {
        return None;
    }
    let first = needle[0];
    let limit = hay.len() - needle.len();
    let mut i = from;
    while i <= limit {
        if hay[i] == first && &hay[i..i + needle.len()] == needle {
            return Some(i);
        }
        i += 1;
    }
    None
}

struct MatchSpan {
    start: usize,
    end: usize,
    label: &'static [u8],
}

/// Scans a single JSON string's inner bytes (excluding surrounding quotes) for
/// the next secret or PII span starting at or after `cursor`.
fn find_next_match(content: &[u8], cursor: usize, cfg: &GuardSettings<'_>) -> Option<MatchSpan> {
    let n = content.len();
    let mut i = cursor;
    while i < n {
        let b = content[i];

        // 1. Custom keywords (checked early when configured)
        if cfg.custom_count > 0 {
            let mut k = 0usize;
            while k < cfg.custom_count {
                let kw = cfg.custom_keywords[k];
                if !kw.is_empty() && b == kw[0] && starts_with_at(content, i, kw) {
                    return Some(MatchSpan {
                        start: i,
                        end: i + kw.len(),
                        label: b"[REDACTED:CUSTOM]",
                    });
                }
                k += 1;
            }
        }

        match b {
            // OpenAI / Anthropic / Stripe-style `sk-` keys
            b's' if cfg.redact_api_keys => {
                let prev_ok = i == 0 || !is_alnum(content[i - 1]);
                if prev_ok && starts_with_at(content, i, b"sk-") {
                    let prefix_len = if starts_with_at(content, i, b"sk-ant-") {
                        7
                    } else if starts_with_at(content, i, b"sk-proj-") {
                        8
                    } else {
                        3
                    };
                    let mut end = i + prefix_len;
                    while end < n && is_token_char(content[end]) {
                        end += 1;
                    }
                    if end - (i + prefix_len) >= 16 {
                        return Some(MatchSpan {
                            start: i,
                            end,
                            label: b"[REDACTED:API_KEY]",
                        });
                    }
                }
            }
            // GitHub PATs (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`)
            b'g' if cfg.redact_api_keys => {
                let prev_ok = i == 0 || !is_alnum(content[i - 1]);
                if prev_ok {
                    let prefix_len = if starts_with_at(content, i, b"github_pat_") {
                        11
                    } else if starts_with_at(content, i, b"ghp_")
                        || starts_with_at(content, i, b"gho_")
                        || starts_with_at(content, i, b"ghu_")
                        || starts_with_at(content, i, b"ghs_")
                        || starts_with_at(content, i, b"ghr_")
                    {
                        4
                    } else {
                        0
                    };
                    if prefix_len > 0 {
                        let mut end = i + prefix_len;
                        while end < n && (content[end].is_ascii_alphanumeric() || content[end] == b'_') {
                            end += 1;
                        }
                        if end - (i + prefix_len) >= 16 {
                            return Some(MatchSpan {
                                start: i,
                                end,
                                label: b"[REDACTED:GITHUB_TOKEN]",
                            });
                        }
                    }
                }
            }
            // AWS Access Key ID (`AKIA[A-Z0-9]{16}`)
            b'A' if cfg.redact_api_keys => {
                let prev_ok = i == 0 || !is_alnum(content[i - 1]);
                if prev_ok && starts_with_at(content, i, b"AKIA") && i + 20 <= n {
                    let mut ok = true;
                    let mut j = i + 4;
                    while j < i + 20 {
                        let c = content[j];
                        if !(c.is_ascii_uppercase() || c.is_ascii_digit()) {
                            ok = false;
                            break;
                        }
                        j += 1;
                    }
                    let next_ok = i + 20 == n || !is_alnum(content[i + 20]);
                    if ok && next_ok {
                        return Some(MatchSpan {
                            start: i,
                            end: i + 20,
                            label: b"[REDACTED:AWS_KEY]",
                        });
                    }
                }
            }
            // Slack tokens (`xoxb-`, `xoxp-`, `xoxa-`, `xoxr-`)
            b'x' if cfg.redact_api_keys => {
                let prev_ok = i == 0 || !is_alnum(content[i - 1]);
                if prev_ok
                    && (starts_with_at(content, i, b"xoxb-")
                        || starts_with_at(content, i, b"xoxp-")
                        || starts_with_at(content, i, b"xoxa-")
                        || starts_with_at(content, i, b"xoxr-"))
                {
                    let mut end = i + 5;
                    while end < n && is_token_char(content[end]) {
                        end += 1;
                    }
                    if end - (i + 5) >= 12 {
                        return Some(MatchSpan {
                            start: i,
                            end,
                            label: b"[REDACTED:SLACK_TOKEN]",
                        });
                    }
                }
            }
            // PEM Private Keys (`-----BEGIN ... PRIVATE KEY-----`)
            b'-' if cfg.redact_private_keys => {
                if starts_with_at(content, i, b"-----BEGIN ") {
                    if let Some(hdr_end) = find_subslice(content, i + 11, b"PRIVATE KEY-----") {
                        let body_start = hdr_end + 16;
                        let end = if let Some(ftr) = find_subslice(content, body_start, b"-----END ") {
                            if let Some(tail) = find_subslice(content, ftr + 9, b"-----") {
                                tail + 5
                            } else {
                                n
                            }
                        } else {
                            body_start
                        };
                        return Some(MatchSpan {
                            start: i,
                            end,
                            label: b"[REDACTED:PRIVATE_KEY]",
                        });
                    }
                }
            }
            // Chinese mobile phone (`1[3-9]\d{9}`)
            b'1' if cfg.redact_phones => {
                let prev_ok = i == 0 || !content[i - 1].is_ascii_digit();
                if prev_ok && i + 11 <= n && (b'3'..=b'9').contains(&content[i + 1]) {
                    let mut digits_ok = true;
                    let mut j = i + 2;
                    while j < i + 11 {
                        if !content[j].is_ascii_digit() {
                            digits_ok = false;
                            break;
                        }
                        j += 1;
                    }
                    let next_ok = i + 11 == n || !content[i + 11].is_ascii_digit();
                    if digits_ok && next_ok {
                        return Some(MatchSpan {
                            start: i,
                            end: i + 11,
                            label: b"[REDACTED:PHONE]",
                        });
                    }
                }
            }
            // Email addresses (`local@domain.tld`)
            b'@' if cfg.redact_emails => {
                if i > cursor && i + 4 < n {
                    let mut start = i;
                    while start > cursor && is_email_local(content[start - 1]) {
                        start -= 1;
                    }
                    let mut end = i + 1;
                    let mut dot_pos = 0usize;
                    while end < n && is_email_domain(content[end]) {
                        if content[end] == b'.' {
                            dot_pos = end;
                        }
                        end += 1;
                    }
                    let local_len = i - start;
                    let domain_ok = dot_pos > i + 1 && end > dot_pos + 2;
                    if local_len >= 1 && local_len <= 64 && domain_ok {
                        return Some(MatchSpan {
                            start,
                            end,
                            label: b"[REDACTED:EMAIL]",
                        });
                    }
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

fn build_block_response(label: &[u8]) -> i64 {
    let prefix = b"{\"action\":\"block\",\"status\":403,\"code\":\"pii_secret_blocked\",\"message\":\"Blocked by Vibex PII & Secret Guard: detected ";
    let suffix = b"\"}";
    let Some(mut out) = OutBuf::alloc(prefix.len() + label.len() + suffix.len()) else {
        return 0;
    };
    out.push_slice(prefix);
    out.push_slice(label);
    out.push_slice(suffix);
    out.finish_packed()
}

fn run_phase_filter(envelope: &[u8], payload_key: &[u8]) -> i64 {
    let cfg = parse_settings(envelope);
    let Some((val_start, val_end)) = find_object_field(envelope, payload_key) else {
        return 0;
    };
    let payload = &envelope[val_start..val_end];

    // Fast-path scan: inspect only non-key JSON string values so JSON keys &
    // structure are never mutated.
    let mut first_hit_label: Option<&'static [u8]> = None;
    let mut idx = 0usize;
    while idx < payload.len() {
        if payload[idx] == b'"' {
            let str_end = skip_json_string(payload, idx);
            // Determine whether this string is an object key (followed by ':').
            let mut look = str_end;
            while look < payload.len() && is_ws(payload[look]) {
                look += 1;
            }
            let is_key = look < payload.len() && payload[look] == b':';
            if !is_key && str_end > idx + 2 {
                let inner = &payload[idx + 1..str_end - 1];
                if let Some(m) = find_next_match(inner, 0, &cfg) {
                    first_hit_label = Some(m.label);
                    break;
                }
            }
            idx = str_end;
        } else {
            idx += 1;
        }
    }

    let Some(hit_label) = first_hit_label else {
        // Zero matches: fast-path Allow with zero output allocation.
        return 0;
    };

    if cfg.block_mode {
        return build_block_response(hit_label);
    }

    // Redact mode: emit `{"action":"mutate","<payload_key>":<redacted_payload>}`.
    let extra_headroom = payload.len() / 2 + 256;
    let Some(mut out) = OutBuf::alloc(payload.len().saturating_add(extra_headroom)) else {
        return 0;
    };
    out.push_slice(b"{\"action\":\"mutate\",\"");
    out.push_slice(payload_key);
    out.push_slice(b"\":");

    let mut pos = 0usize;
    while pos < payload.len() {
        if payload[pos] == b'"' {
            let str_end = skip_json_string(payload, pos);
            let mut look = str_end;
            while look < payload.len() && is_ws(payload[look]) {
                look += 1;
            }
            let is_key = look < payload.len() && payload[look] == b':';
            if is_key || str_end <= pos + 2 {
                out.push_slice(&payload[pos..str_end]);
            } else {
                out.push_byte(b'"');
                let inner = &payload[pos + 1..str_end - 1];
                let mut cur = 0usize;
                while cur < inner.len() {
                    if let Some(m) = find_next_match(inner, cur, &cfg) {
                        out.push_slice(&inner[cur..m.start]);
                        out.push_slice(m.label);
                        cur = m.end;
                    } else {
                        out.push_slice(&inner[cur..]);
                        break;
                    }
                }
                out.push_byte(b'"');
            }
            pos = str_end;
        } else {
            out.push_byte(payload[pos]);
            pos += 1;
        }
    }

    out.push_byte(b'}');
    out.finish_packed()
}

#[unsafe(no_mangle)]
pub extern "C" fn vibex_on_request(ptr: i32, len: i32) -> i64 {
    if ptr <= 0 || len <= 0 {
        return 0;
    }
    let slice = unsafe { core::slice::from_raw_parts(ptr as *const u8, len as usize) };
    run_phase_filter(slice, b"request")
}

#[unsafe(no_mangle)]
pub extern "C" fn vibex_on_response(ptr: i32, len: i32) -> i64 {
    if ptr <= 0 || len <= 0 {
        return 0;
    }
    let slice = unsafe { core::slice::from_raw_parts(ptr as *const u8, len as usize) };
    run_phase_filter(slice, b"response")
}
