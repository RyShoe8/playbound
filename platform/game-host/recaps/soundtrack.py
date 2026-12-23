"""An original two-note PlayBound signature and a low bed. No player audio."""
from array import array
from math import sin, exp, tau
from random import Random
import sys
import wave

RATE=24000


def compose(path,d):
    rng=Random(26)
    seconds=d["frames"]/d["fps"]
    samples=array("f",[0])*round(seconds*RATE)
    base=146.832 if d["et"] else 164.814

    def tone(at,hz,length,volume,sweep=0,attack=.006,decay=4):
        pos=round(RATE*at)
        for i in range(min(int(RATE*length),len(samples)-pos)):
            t=i/RATE
            u=t/length
            env=min(1,t/attack,(length-t)/.05)*exp(-decay*u)
            phase=tau*(hz*t+sweep*.045*(1-exp(-t/.045)))
            samples[pos+i]+=volume*env*(sin(phase)+.13*sin(phase*2))

    def wash(at,length,volume):
        pos=round(RATE*at)
        low=high=0
        for i in range(min(int(RATE*length),len(samples)-pos)):
            x=rng.uniform(-1,1)
            u=i/(RATE*length)
            low+=.025*(x-low)
            high+=(.06+.34*u)*(x-high)
            samples[pos+i]+=volume*(high-low)*sin(u*3.14159)**2

    def chord(at,gain):
        for i,m in enumerate((1,1.5,2,2.5,3)):
            tone(at+.054*i,base*m,1.7,gain/(1+i*.32),attack=.017)
        tone(at,56,.73,.20,105)
        wash(at,.44,.09)

    report=seconds-d["tail"]/d["fps"]
    chord(.24,.14)
    for at in (.04,.14,.24):
        tone(at,base*7,.06,.036,160)
    for t in (0,report):
        tone(t+.52,base*3,.63,.067)
        tone(t+.72,base*4,.95,.076)
    wash(3.34,.76,.18)
    # Soft, syncopated quarter notes under silent gameplay.
    step=.6 if d["et"] else .52
    beat=0
    while 4+beat*step < report-.3:
        at=4+beat*step
        if beat%4 in (0,2):
            tone(at,52,.33,.135,98)
        if beat%4==2:
            wash(at,.135,.115)
        wash(at+step/2,.052,.066)
        root=base*(1,.841,.749,.891)[beat//8%4]
        if beat%2==0:
            tone(at,root/2,.79,.10,attack=.025)
            tone(at+.022,root*1.5,.84,.041,attack=.056)
        tone(at+.04,root*(2,3,4,3,2,3,1.5,2)[beat%8],.53,.033,attack=.019)
        beat+=1
    for clip in d["clips"][1:]:
        t=clip["start"]+d["lead"]/d["fps"]
        wash(t-.16,.3,.10)
        tone(t,base*4,.12,.049)
    wash(report-.4,.48,.19)
    chord(report,.112)
    tone(report+1,base,.5,.052)
    for i in range(d["tail"]//d["fps"]-2):
        tone(report+i+.8,base*(1,1.5,2,1.5)[i%4],1.7,.066,attack=.18)
    tone(seconds-1.12,base*3,.52,.14)
    tone(seconds-.95,base*4,.94,.17)
    tone(seconds-.95,base,.94,.13)
    scale=27000/max(.63,max(map(abs,samples)))
    pcm=array("h",(round(s*scale) for s in samples))
    if sys.byteorder!="little":
        pcm.byteswap()
    with wave.open(str(path),"wb") as out:
        out.setparams((1,2,RATE,len(pcm),"NONE",""))
        out.writeframes(pcm.tobytes())
