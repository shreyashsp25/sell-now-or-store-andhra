"""Andhra place names written in Telugu letters (for mandis with no verified Telugu name yet).
Rule-based and approximate (long vowels and t/d sounds are guessed from common place-name endings), so every name
it makes is stored with te_src = "translit" and can be corrected; verified names (Wikidata) always win."""
import re

V = {"aa": "ా", "ee": "ీ", "ii": "ీ", "oo": "ూ", "uu": "ూ", "ai": "ై", "au": "ౌ", "ou": "ౌ", "a": "", "i": "ి", "u": "ు", "e": "ె", "o": "ొ"}
VI = {"aa": "ఆ", "ee": "ఈ", "ii": "ఈ", "oo": "ఊ", "uu": "ఊ", "ai": "ఐ", "au": "ఔ", "ou": "ఔ", "a": "అ", "i": "ఇ", "u": "ఉ", "e": "ఎ", "o": "ఒ"}
C = {"ksh": "క్ష", "chh": "ఛ", "kh": "ఖ", "gh": "ఘ", "ch": "చ", "jh": "ఝ", "th": "త", "dh": "ధ", "ph": "ఫ", "bh": "భ", "sh": "శ",
     "k": "క", "c": "క", "g": "గ", "j": "జ", "t": "త", "d": "ద", "n": "న", "p": "ప", "b": "బ", "m": "మ", "y": "య", "r": "ర",
     "l": "ల", "v": "వ", "w": "వ", "s": "స", "h": "హ", "f": "ఫ", "z": "జ", "x": "క్స", "q": "క"}
# whole endings and pieces that Telugu writes in a fixed way
ENDS = [("palle", "పల్లె"), ("pally", "పల్లి"), ("palli", "పల్లి"), ("peta", "పేట"), ("pet", "పేట"), ("patnam", "పట్నం"), ("gudem", "గూడెం"),
        ("puram", "పురం"), ("varam", "వరం"), ("kota", "కోట"), ("konda", "కొండ"), ("giri", "గిరి"), ("wada", "వాడ"), ("vada", "వాడ"),
        ("palem", "పాలెం"), ("pur", "పురం"), ("ur", "ూరు"), ("uru", "ూరు"), ("ool", "ూలు"), ("ole", "ోలు"), ("dole", "డోలు")]

def word(w: str) -> str:
    w = w.lower()
    tail = ""
    for e, te in ENDS:
        if w.endswith(e) and len(w) > len(e) + 1:
            w, tail = w[: -len(e)], te
            break
    w = w.replace("nt", "Nt")                                # retroflex t after n in most Andhra names (Guntur); nd stays dental (Nandigama)
    out, i, prev_c = [], 0, False
    while i < len(w):
        if w[i] == "N" and i + 1 < len(w) and w[i + 1] in "td":   # anusvara + retroflex
            out.append("ం" + ("ట" if w[i + 1] == "t" else "డ")); i += 2; prev_c = True; continue
        v = next((x for x in ("aa", "ee", "ii", "oo", "uu", "ai", "au", "ou", "a", "i", "u", "e", "o") if w.startswith(x, i)), None)
        if v:
            out.append(V[v] if prev_c else VI[v]); i += len(v); prev_c = False; continue
        c = next((x for x in ("ksh", "chh", "kh", "gh", "ch", "jh", "th", "dh", "ph", "bh", "sh") if w.startswith(x, i)), w[i])
        if c not in C: i += 1; continue
        nxt = w[i + len(c)] if i + len(c) < len(w) else ""
        if c in ("n", "m") and nxt and nxt not in "aeiou" and nxt not in "ny":
            out.append("ం"); i += 1; prev_c = False; continue
        if prev_c: out.append("్")
        out.append(C[c]); i += len(c); prev_c = True
    s = "".join(out)
    if tail:
        if tail[0] in "ాిీుూెేొోౌై" and not prev_c: s = s + "య"      # a vowel sign needs a letter to sit on
        s += tail
    elif prev_c:
        s = s[:-1] + "ం" if s.endswith("మ") else s + "ు"          # Kuppam -> కుప్పం; Telugu names end in a vowel (Guntur-u)
    return s

def telugu_letters(name: str) -> str:
    base = re.split(r"[,(]", name)[0]
    base = re.sub(r"(?i)\b(rythu ?bazar|rbz|sub ?yard|yard|market|amc|apmc)\b", " ", base)
    return " ".join(word(w) for w in re.findall(r"[A-Za-z]+", base) if len(w) > 1 or w.isupper())

if __name__ == "__main__":
    for n in ["Tiruvuru", "Guntur", "Adoni", "Nandigama", "Hindupur", "Kurnool", "Bhimadole", "Chilakaluripet", "Kuppam", "Madanapalli", "Markapur", "Macharla", "Tenali", "Jaggayyapeta", "Kaikaluru"]:
        print(n, telugu_letters(n))
