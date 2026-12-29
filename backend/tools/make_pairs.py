"""Makes the synthetic word pairs that fit_contrasts.py also learns from and is tested on.

    make_pairs.py PART PARTS OUT.npz      run one process for each part, 0 to PARTS - 1"""

import sys
from pathlib import Path

import numpy as np
sys.path.insert(0, str(Path(__file__).parents[1]))
from kokoro_onnx import Kokoro
from app.engines.pronunciation import Pronouncer
M=Path("E:/viva-models")
part,parts=int(sys.argv[1]),int(sys.argv[2])
pairs={"iː/ɪ":"sheep ship,leave live,seat sit,feel fill,beach bitch".replace("beach bitch","heat hit"),"ɛ/æ":"bed bad,men man,pen pan,said sad,guess gas","ʌ/æ":"cup cap,much match,fun fan,cut cat,hut hat","ʊ/uː":"full fool,pull pool,look Luke,could cooed,wood wooed",
"θ/s":"think sink,thick sick,mouth mouse,path pass,thumb sum","ð/z":"then zen,breathe breeze,clothe close,with whizz,teethe tease","ð/d":"they day,then den,those doze,there dare,than Dan","v/w":"vest west,vine wine,vet wet,veil whale,vow wow","l/ɹ":"light right,long wrong,glass grass,lead read,collect correct",
"n/ŋ":"thin thing,sin sing,ban bang,win wing,ran rang","l/n":"light night,low no,let net,line nine,slow snow","s/ʃ":"see she,sip ship,sign shine,save shave,mass mash","tʃ/ʃ":"chair share,cheap sheep,watch wash,chew shoe,catch cash","p/b":"pack back,pie buy,cap cab,pear bear,rope robe","t/d":"try dry,town down,seat seed,write ride,tie die","k/ɡ":"coat goat,class glass,back bag,came game,card guard","f/v":"fan van,leaf leave,ferry very,safe save,fine vine","s/z":"price prize,ice eyes,rice rise,loose lose,bus buzz","eɪ/ɛ":"late let,pain pen,wait wet,sale sell,taste test","oʊ/ɔː":"boat bought,low law,coat caught,woke walk,so saw","ɜː/ɔː":"work walk,bird board,shirt short,her haw,fur four","aɪ/æ":"like lack,bike back,hide had,mine man,sight sat","h/f":"hat fat,hit fit,hole foal,hear fear,heat feet","dʒ/tʃ":"joke choke,jeep cheap,edge etch,rich ridge,jane chain"}
items=[(c,*p.split(),) for c,l in pairs.items() for p in l.split(",")]
items=items[part::parts]
k=Kokoro(str(M/"kokoro/kokoro.onnx"),str(M/"kokoro/voices-v1.0.bin")); pr=Pronouncer(M/"phonemes",threads=2)
def say(w,v):
    a,r=k.create(w,voice=v,speed=0.9,lang="en-us" if v[0]=="a" else "en-gb")
    n=int(len(a)*16000/r); a=np.interp(np.linspace(0,len(a)-1,n),np.arange(len(a)),a)
    a=np.concatenate([np.zeros(4800),a,np.zeros(4800)])
    return (np.clip(a,-1,1)*32000).astype("<i2").tobytes()

keep={}
for c,a,b in items:
    for v in ("af_heart","am_michael","bf_emma","bm_george"):
        for said,other in ((a,b),(b,a)):
            keep["|".join((c,v,said,other))]=pr.posteriors(say(said,v)).astype(np.float16)
np.savez(sys.argv[3],**keep)
