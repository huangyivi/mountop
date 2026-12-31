"""Original 32-pixel arcade prop and departure effect atlas."""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw

sheet = Image.new('RGBA', (256, 192))
ink = '#25263d'

def frame(row, col, paint):
    image = Image.new('RGBA', (32, 32))
    paint(ImageDraw.Draw(image), col)
    sheet.paste(image, (col * 32, row * 32))

def prop(d, t):
    y = 10 if t < 5 else 8 + t - 5
    d.polygon([(2,y+6),(6,y+2),(17,y+2),(19,y),(25,y),(28,y+3),(28,y+10),
               (25,y+13),(15,y+12),(12,y+16),(6,y+16),(5,y+13),(8,y+9),(3,y+10)],fill='#4e8395',outline=ink)
    d.polygon([(18,y+2),(24,y+1),(26,y+4),(26,y+9),(24,y+11),(19,y+10)],fill='#ee9255')
    d.line([(5,y+6),(8,y+4),(16,y+4)],fill='#a5e5d6',width=2)
    d.line([(9,y+9),(15,y+9),(18,y+7)],fill='#304f6a',width=2)
    d.rectangle((23,y+4,27,y+8),fill='#7f484f',outline=ink)

def burst(d,t):
    r=min(15,6+t*2)
    d.polygon([(16,16-r),(19,12),(16+r,10),(22,16),(16+r,23),(18,21),(13,16+r),(12,21),(16-r,17),(10,13)],fill='#ea9862',outline='#965362')
    d.polygon([(15,9),(18,13),(23,14),(20,17),(20,23),(16,20),(11,22),(12,17),(9,14),(14,14)],fill='#ffe7a5')
    d.rectangle((14,14,18,17),fill='#fff6d9')

def smoke(d,t):
    for i,(x,y) in enumerate([(10,25),(18,19),(23,13)]):
        y-=t
        s=3+(t+i)//3
        d.polygon([(x-s,y),(x-2,y-s),(x+2,y-s),(x+s,y-2),(x+s,y+2),(x+2,y+s),(x-2,y+s)],fill=('#e0dcd0','#b5c6bf','#8aaeb0')[min(t//3,2)],outline='#536a79')
        d.point((x-1,y-2),fill='#eef1df')

def seal(d,t):
    if t>=4:
        d.polygon([(13,3),(20,3),(22,6),(21,16),(18,19),(14,17),(12,13),(9,16),(7,12),(9,8)],fill='#ffcb7a',outline=ink)
        d.line((12,22,17,22),fill='#ffcb7a',width=2)
        return
    d.polygon([(6,4),(21,4),(26,9),(26,26),(6,26)],fill='#f1e3bd',outline=ink)
    d.line((8,24,24,24),fill='#ac8c75')
    d.line((9,12,21,12),fill='#a68b74')
    d.line((9,15,18,15),fill='#a68b74')
    d.rounded_rectangle((11,17,23,22),radius=1,fill='#ab565b',outline='#713e51')

def sparks(d,t):
    rng=Random(26)
    for _ in range(13-t):
        x=rng.randint(5,26)
        y=rng.randint(4,27)
        color=rng.choice(['#f1ab61','#ffdf9b','#78c6b1','#d092ae'])
        d.polygon([(x,y-2),(x+2,y),(x,y+2),(x-2,y)],fill=color)

def boss_gear(d,t):
    y=2+(t%2 if t<4 else 0)
    d.polygon([(4,y+6),(7,y+2),(12,y),(21,y),(25,y+4),(25,y+10),(19,y+11),(12,y+10),(4,y+10),(1,y+8)],fill='#34495f',outline=ink)
    d.line((8,y+3,20,y+3),fill='#607581',width=2)
    d.line([(8,y+4),(6,y+9),(6,y+15)],fill=ink,width=2)
    d.rounded_rectangle((4,y+10,10,y+18),radius=1,fill='#d6aa82',outline=ink)
    d.line((6,y+12,6,y+15),fill='#f4d7a0')
    d.rectangle((16,y+10,21,y+14),outline=ink,width=2)
    d.line((10,y+12,15,y+12),fill=ink)

for row,painter in enumerate((prop,burst,smoke,seal,sparks,boss_gear)):
    for col in range(8):
        frame(row,col,painter)

if __name__=='__main__':
    sheet.save(Path(__file__).resolve().parents[2] / 'web/public/art/r1/departure.png')
