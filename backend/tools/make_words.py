"""Builds app/data/words.txt: common English words for pronunciation practice, the most common first.

    make_words.py WHISPER_TOKENIZER.json en_US.dic en_GB.dic

The order comes from the vocabulary of the speech model (GPT-2's, MIT licence), which was built from how often
words are used. Both spelling dictionaries must know a word, which removes names and fragments."""

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

HOW_MANY = 8000
# Fragments, abbreviations and informal bits that the dictionaries accept.
NOT_WORDS = set("""re con pro ha ex sh ab comp dis app rem def reg min col mod op gr disc rec sec cont act comm inst fin exp met spec stat cent bro sol prom hist org orig sent deb er viol ant tax anal mag sum opt doc enc rev educ ill rad mat prop
fem via mar non dam pub phys cult abs neg norm cal lo cl coll sett bi trig arr fol pun rum pref pic mac fro cos pm fur lib gal pp ye ft vol tun rem hosp mg km mm cm lux semi arc cir vend enc misc pa thou kg tier fut cub meta nit glob esp mush ate
esp rode mod nu ow um uh ugh huh hey ya yo mi ii iv vi xi viz ssh ml mph lb sq hex null git repo ta whit cad pap amp fa hi ho hum aka oz mc ed al en est lat imp ref char demo config param enum bool sync async admin info intro temp max mini rep dept
dunno gonna wanna gotta thy thee hath ye ado anime cringe tum tut ti lam lac nap psi mic sup haw ne din nil exec masc undo mod qua ion ode ore orb ale ail elf ere nay ass bio bloc rad vet dub wed sip rig keg rut hoc hem ad vs etc sir ma pas sou brig prow blitz ammo recon spec
ac bot emo gel geo gram hub logo mega mob nah nano okay pal peri plea sci sub tad tec tho tri typo tux wiki yep nope lol sic sham hack porn sexy lingerie
ext diff opp ca writ tot bud deg chem cert pus bur pip tort wont cant hemp quo encl ping ante ell orc glam geek bod sob bog cob pent gent wast gad foll psycho psychopath vulgar amen god gods lord evil brethren proletariat thyroid fetus messiah cor cur don em login co col trans bourgeois neigh gall ingest cons ins pros ops vs""".split())
# Spelt the same but said in two ways, so nobody can tell from one word which is meant.
TWO_WAYS = set("""read lead live lives close closed tear tears wind winds bow row minute desert object content present project record refuse sewer wound use used uses excuse house abuse dove does bass polish invalid moderate separate estimate
graduate duplicate alternate deliberate conduct contract conflict contest contrast convert export import increase insult permit produce progress protest rebel subject suspect transport upset perfect frequent advocate associate appropriate
approximate intimate articulate elaborate delegate degenerate animate coordinate subordinate address research detail extract impact decrease digest escort reject survey transfer compound console converse entrance incense august resume
attribute commune compact concert defect discount exploit finance insert offset torment sow sake learned blessed aged agape mow number lower slough moped wicked rugged beloved supposed diffuse consummate affect process update upgrade
objects contents presents projects records contracts conflicts exports imports increases permits subjects suspects transports estimates graduates contrasts""".split())
# Easy words from the classic pairs, such as ship and sheep, wherever the vocabulary puts them.
EASY = """sheep ship seat sit feel fill heat hit bed bad men man pen pan said sad guess gas cup cap much match fun fan cut cat hut hat full fool pull pool wood think sink thick sick mouth mouse path pass thumb sum then zen breathe breeze
clothe they day den those doze there dare than vest west vine wine vet wet veil whale vow wow light right long wrong glass grass collect correct thin thing sin sing ban bang win wing ran rang night low no let net line nine slow snow see she
sip sign shine save shave mass mash chair share cheap watch wash chew shoe catch cash pack back pie buy cab pear bear rope robe try dry town down seed write ride tie coat goat class bag came game card guard van leaf leave ferry very safe fine
price prize ice eyes rice rise loose lose bus buzz late pain wait sale sell taste test boat bought law caught woke walk so saw work bird board shirt short her fur four like lack bike hide had mine sight sat hot fat fit hole foal hear fear feet
joke choke jeep edge rich ridge fly fry play pray glow grow cloud crowd""".split()
# Not for a classroom.
UNKIND = re.compile(
    r"^(sex|fuck|shit|dick|cock|cunt|bitch|bast|whore|slut|porn|nude|naked|tit|boob|breast|penis|vagin|anal|anus|rape|rapi|rapist|orgas|masturb|erect|ejac|semen|sperm|condom|hooker|prostitut|strip|fetish|kink|horny|foreskin|genital|"
    r"kill|murder|suicid|terror|genocid|massacre|slaughter|behead|tortur|corpse|bomb|gun|rifle|pistol|ammun|bullet|nazi|hitler|jihad|racis|nigg|negro|fag|gay|lesb|homo|trans?gend|queer|retard|cripple|moron|idiot|stupid|dumb|crap|piss|damn|hell$|bloody|bastard|"
    r"arse|ass$|asses|asshol|butt$|butts|turd|fart|poop|puke|vomit|drug|cocain|heroin|marij|cannab|meth$|meth[a-z]*amph|weed$|crack$|overdos|abort|molest|abus|assault|incest|pedo|paedo|slave|slavery|lynch|devil|satan|whip|bra$|bras$|panties|thong|suck|screw|cum$|cums|coward|loser|fat$|ugly|"
    r"tibet|taiwan|islamist|zion|commun(ist|ism)|fasc|supremac|execut(ion|ed)$|hostage|hijack|stab|strangl|gore|gory|homicid|infanticid|cannibal|savage|beheading|die$|dies$|died$|dead|death|deadly|grave$|coffin|funeral|cancer|tumou?r|leuk|corps$)"
)


def known(file: str) -> set[str]:
    """Every word of a Hunspell dictionary, with its endings: the .aff file beside it has the rules."""
    rules = defaultdict(list)
    for line in Path(file).with_suffix(".aff").read_text(encoding="utf-8", errors="replace").splitlines():
        part = line.split()
        if len(part) >= 5 and part[0] == "SFX":
            strip, add = part[2].replace("0", ""), part[3].split("/")[0].replace("0", "")
            rules[part[1]].append((strip, add, re.compile(f"(?:{part[4]})$")))
    out = set()
    for line in Path(file).read_text(encoding="utf-8", errors="replace").splitlines():
        word, _, flags = line.split()[0].partition("/") if line.split() else ("", "", "")
        out.add(word)
        out |= {word[: len(word) - len(strip)] + add for f in flags for strip, add, ends in rules[f] if word.endswith(strip) and ends.search(word)}
    return out


def main() -> None:
    vocabulary = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["model"]["vocab"]

    allowed = known(sys.argv[2]) & known(sys.argv[3])
    ordered = [w[1:] for w, _ in sorted(vocabulary.items(), key=lambda x: x[1]) if re.fullmatch(r"Ġ[a-z]{2,14}", w)]
    words = [w for w in ordered if w in allowed and w not in NOT_WORDS | TWO_WAYS and not UNKIND.match(w) and not re.search("fuck|shit|sexual|^lust", w) and re.search(r"[aeiouy]", w)][:HOW_MANY]
    words = list(dict.fromkeys(words[:600] + EASY + words[600:]))
    out = Path(__file__).parents[1] / "app/data/words.txt"
    out.write_text("\n".join(words) + "\n", encoding="utf-8")
    print(len(words), "words")


if __name__ == "__main__":
    main()
