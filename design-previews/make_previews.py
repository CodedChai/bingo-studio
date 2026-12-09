from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import json, math, random, zipfile

OUT = Path(__file__).resolve().parent
W,H = 1600,1900
FONT = Path('/usr/share/fonts/truetype')
FONTS = {
 'black': FONT/'lato/Lato-Black.ttf',
 'blacki': FONT/'lato/Lato-BlackItalic.ttf',
 'bold': FONT/'lato/Lato-Bold.ttf',
 'body': FONT/'lato/Lato-Semibold.ttf',
 'regular': FONT/'lato/Lato-Regular.ttf',
 'serif': FONT/'dejavu/DejaVuSerif-Bold.ttf',
 'serifi': FONT/'dejavu/DejaVuSerif.ttf',
 'mono': FONT/'dejavu/DejaVuSansMono.ttf',
 'monob': FONT/'dejavu/DejaVuSansMono-Bold.ttf',
}
# Keep the input identical across all concepts; these are fictional example predictions.
PHRASES = [
 'A surprise sequel', '“One more thing”', 'A brand-new JRPG', 'Release date: next year', 'An unexpected crossover',
 'A dramatic door', 'A beautiful pixel-art game', 'An adorable sidekick', 'Someone says “immersive”', 'A mysterious countdown',
 'Fishing minigame', 'A remake of a remake', 'A Persona reveal', 'A very big sword', 'A game with a dog',
 '“Available today”', 'Space, but spooky', 'A returning fan favorite', 'An orchestral trailer', 'The crowd loses it',
 'A cozy farming sim', 'A cinematic slow walk', 'A reveal within a reveal', 'A new indie obsession', '“Wishlist now”',
]
assert len(PHRASES) == 25 and len(set(PHRASES)) == 25
BOXES = []

def font(size, face='body'):
    return ImageFont.truetype(str(FONTS[face]), int(size))

def text(d, xy, value, size=24, face='body', fill='#ffffff', anchor='lt', **kw):
    d.text(xy, value, font=font(size,face), fill=fill, anchor=anchor, **kw)

def tracking(d, xy, value, size, fill, spacing=4, face='mono'):
    x,y = xy
    f=font(size,face)
    for ch in value:
        d.text((x,y),ch,font=f,fill=fill,anchor='lt')
        x += d.textlength(ch,font=f)+spacing
    return x

def fit_lines(value, f, width):
    result=[]; line=''
    for word in value.split():
        trial=(line+' '+word).strip()
        if f.getlength(trial) <= width:
            line=trial
        else:
            if line: result.append(line)
            line=word
    if line: result.append(line)
    return result

def cell_text(d, box, value, color, face='body', start=46, label=''):
    l,t,r,b=box
    for size in range(start,23,-1):
        f=font(size,face)
        lines=fit_lines(value,f,r-l-44)
        leading=round(size*1.22)
        if max(f.getlength(s) for s in lines)<=r-l-44 and len(lines)*leading<=b-t-82:
            break
    else: raise AssertionError('Text did not fit: '+value)
    blockh=len(lines)*leading
    top=(t+b-blockh)/2+9
    for k,line in enumerate(lines):
        bbox=d.textbbox(((l+r)/2,top+k*leading),line,font=f,anchor='mt')
        assert bbox[0]>=l+12 and bbox[2]<=r-12 and bbox[1]>=t+12 and bbox[3]<=b-12,(label,value,bbox,box)
        d.text(((l+r)/2,top+k*leading),line,font=f,anchor='mt',fill=color)
    BOXES.append({'theme':label,'phrase':value,'font_px':size,'lines':len(lines)})

def star(d, x,y,r,color):
    points=[]
    for k in range(8):
        a=math.pi*k/4-math.pi/2
        rr=r if k%2==0 else r*.26
        points.append((x+math.cos(a)*rr,y+math.sin(a)*rr))
    d.polygon(points,fill=color)

def title_line(d, xy, value, size, face, color, width):
    while font(size,face).getlength(value)>width:
        size-=1
    text(d,xy,value,size,face,color)

def cell_box(i, gap=0):
    x,y,edge=90,430,1420
    unit=edge/5
    row,col=divmod(i,5)
    return (round(x+col*unit+gap),round(y+row*unit+gap),round(x+(col+1)*unit-gap),round(y+(row+1)*unit-gap))

def neon():
    im=Image.new('RGB',(W,H),'#101022');d=ImageDraw.Draw(im,'RGBA')
    for x in range(-1600,2000,100):
        d.line([(x,0),(x+1900,1900)],fill=(92,72,164,24),width=2)
    glow=Image.new('RGBA',(W,H));gd=ImageDraw.Draw(glow)
    gd.rounded_rectangle((58,398,1542,1872),radius=18,outline='#7763ff',width=16)
    im=Image.alpha_composite(im.convert('RGBA'),glow.filter(ImageFilter.GaussianBlur(21))).convert('RGB');d=ImageDraw.Draw(im,'RGBA')
    d.polygon([(90,52),(108,34),(126,52),(108,70)],fill='#c7ff64')
    tracking(d,(145,39),'THE SHOWCASE EDITION',21,'#c7ff64',4)
    tracking(d,(1167,41),'PLAYER 01',18,'#9e9cc7',3)
    title_line(d,(83,104),'SHOWCASE',129,'blacki','#f4f1ff',1150)
    text(d,(93,232),'BINGO',155,'blacki','#ff70cf')
    text(d,(87,226),'BINGO',155,'blacki','#f4f1ff')
    tracking(d,(650,338),'INSERT YOUR PREDICTIONS',20,'#aaa6ca',3)
    # Abstract D-pad and pixel spark in the upper-right, not a brand logo.
    px,py=1370,202
    d.rounded_rectangle((px-27,py-78,px+27,py+78),radius=7,fill='#292542',outline='#a69aff',width=2)
    d.rounded_rectangle((px-78,py-27,px+78,py+27),radius=7,fill='#292542',outline='#a69aff',width=2)
    star(d,1466,307,35,'#c7ff64');star(d,1260,116,17,'#ff70cf')
    d.rounded_rectangle((74,414,1526,1866),radius=14,fill='#6752b4',outline='#a291ed',width=2)
    for i,value in enumerate(PHRASES):
        l,t,r,b=cell_box(i,3)
        d.rectangle((l,t,r,b),fill='#17172d' if (i//5+i%5)%2==0 else '#1e1b35')
        text(d,(l+17,t+16),f'{i+1:02}',17,'mono','#77718f')
        d.line((r-36,t+17,r-17,t+17,r-17,t+36),fill='#7d6cae',width=2)
        cell_text(d,(l,t,r,b),value,'#f2efff',start=46,label='A')
    d.line((89,413,382,413),fill='#c7ff64',width=5)
    d.line((1222,1867,1526,1867),fill='#ff70cf',width=5)
    for i in range(7):d.rectangle((93+i*25,1877,107+i*25,1884),fill='#c7ff64' if i<4 else '#39304f')
    tracking(d,(1106,1873),'GOOD LUCK, PLAYER.',15,'#9d96b8',2)
    return im

def manga():
    im=Image.new('RGB',(W,H),'#fff9e9');d=ImageDraw.Draw(im,'RGBA')
    ink='#201f24';red='#ef4b3b'
    # Screen-tone texture, kept out of the text-bearing areas.
    for yy in range(15,420,16):
        for xx in range(15,W,16):
            if xx>1120 or xx<60:d.ellipse((xx,yy,xx+3,yy+3),fill=(32,31,36,35))
    d.polygon([(72,42),(668,42),(648,83),(54,83)],fill=ink)
    tracking(d,(87,50),'THE PREDICTION ISSUE',21,'#fff9e9',3,face='bold')
    text(d,(86,119),'SHOWCASE',125,'blacki',ink)
    text(d,(81,237),'BINGO!',157,'serif',red)
    d.line((94,397,1130,397),fill=ink,width=5)
    # A printed speech balloon / starburst.
    points=[]
    for k in range(36):
        angle=2*math.pi*k/36; rr=145 if k%2==0 else 125
        points.append((1357+math.cos(angle)*rr,235+math.sin(angle)*rr))
    d.polygon(points,fill=red,outline=ink,width=5)
    text(d,(1357,182),'YOUR',38,'black','#fff9e9',anchor='mt')
    text(d,(1357,229),'CALL!',44,'blacki','#fff9e9',anchor='mt')
    for i,value in enumerate(PHRASES):
        l,t,r,b=cell_box(i,4)
        d.rectangle((l+4,t+5,r+4,b+5),fill=ink)
        d.rectangle((l,t,r,b),fill='#fffdf5',outline=ink,width=4)
        if i%5 in (0,4):
            for yy in range(t+9,t+51,9):
                for xx in range(r-57,r-8,9):
                    if xx-r+57 > yy-t-9:d.ellipse((xx,yy,xx+2,yy+2),fill=(239,75,59,80))
        # The small black index tab grounds the comic-panel system.
        d.polygon([(l+3,t+3),(l+52,t+3),(l+45,t+36),(l+3,t+36)],fill=ink)
        text(d,(l+12,t+9),f'{i+1:02}',17,'monob','#fff9e9')
        cell_text(d,(l,t,r,b),value,ink,face='bold',start=47,label='B')
    star(d,113,1880,12,red)
    tracking(d,(143,1871),'VERY SPECIFIC. PROBABLY WRONG.',16,ink,2,face='bold')
    text(d,(1505,1872),'VOL. 01',16,'monob',ink,anchor='rt')
    return im

def after_hours():
    im=Image.new('RGB',(W,H));d=ImageDraw.Draw(im)
    top=(44,24,61);mid=(123,49,70);bot=(213,104,65)
    for y in range(H):
        if y<780:a,b,u=top,mid,y/780
        else:a,b,u=mid,bot,(y-780)/(H-780)
        col=tuple(round(a[k]+(b[k]-a[k])*u) for k in range(3))
        d.line((0,y,W,y),fill=col)
    d=ImageDraw.Draw(im,'RGBA');cream='#fff0d8'
    # An analog sunset, abstract and muted enough to stay behind the headline.
    d.ellipse((1150,92,1515,457),fill=(255,174,103,68))
    for yy in range(120,440,12):d.rectangle((1125,yy,1540,yy+5),fill=(69,29,62,120))
    d.arc((1130,70,1530,470),190,350,fill='#efae84',width=2)
    tracking(d,(94,44),'A NIGHT OF WILD PREDICTIONS',20,'#f0ba99',4)
    text(d,(88,113),'Showcase',122,'serifi',cream)
    text(d,(80,243),'BINGO',140,'serif',cream)
    d.line((95,398,1504,398),fill=(255,229,199,100),width=2)
    for i,value in enumerate(PHRASES):
        l,t,r,b=cell_box(i,7)
        d.rounded_rectangle((l+3,t+7,r+3,b+7),radius=14,fill=(33,14,43,100))
        d.rounded_rectangle((l,t,r,b),radius=14,fill='#fff1dd')
        d.ellipse((l+16,t+16,l+50,t+50),outline='#d9a28b',width=2)
        text(d,(l+33,t+24),str(i+1),14,'bold','#8e5860',anchor='mt')
        cell_text(d,(l,t,r,b),value,'#492c42',start=46,label='C')
    tracking(d,(95,1873),'SIDE A / THE SHOWCASE EDITION',16,'#ffe0bd',3)
    star(d,1485,1882,10,'#ffe0bd')
    return im

def blueprint():
    im=Image.new('RGB',(W,H),'#2449d8');d=ImageDraw.Draw(im,'RGBA')
    white='#f8f9ff';lime='#e5ff72'
    for x in range(20,W,40):d.line((x,0,x,H),fill=(219,234,255,10),width=1)
    for y in range(20,H,40):d.line((0,y,W,y),fill=(219,234,255,10),width=1)
    d.rectangle((90,40,120,68),fill=lime)
    tracking(d,(144,44),'YOUR PREDICTIONS, ON RECORD.',20,white,3)
    text(d,(83,109),'SHOWCASE',126,'black',white)
    text(d,(80,232),'BINGO',158,'black',white)
    # A tactile sticker counters the rigid technical grid.
    sticker=Image.new('RGBA',(320,320));sd=ImageDraw.Draw(sticker)
    sd.ellipse((8,8,309,309),fill=lime)
    text(sd,(160,68),'I',36,'black','#15318e',anchor='mt')
    text(sd,(160,111),'CALLED',45,'black','#15318e',anchor='mt')
    text(sd,(160,163),'IT.',62,'black','#15318e',anchor='mt')
    sticker=sticker.rotate(12,resample=Image.Resampling.BICUBIC)
    im.paste(sticker,(1205,94),sticker);d=ImageDraw.Draw(im,'RGBA')
    tracking(d,(730,352),'PREDICT / WATCH / REPEAT',18,'#d3dcff',3)
    for i,value in enumerate(PHRASES):
        l,t,r,b=cell_box(i,0)
        d.rectangle((l,t,r,b),fill='#2449d8',outline='#ccd8ff',width=2)
        text(d,(l+17,t+17),f'{i//5+1}.{i%5+1}',17,'mono','#bac9ff')
        cell_text(d,(l,t,r,b),value,white,face='bold',start=46,label='D')
    # Crop marks and registration details give this a designed-poster finish.
    for x,y,sx,sy in [(90,430,-1,-1),(1510,430,1,-1),(90,1850,-1,1),(1510,1850,1,1)]:
        d.line((x+sx*10,y,x+sx*26,y),fill=lime,width=3)
        d.line((x,y+sy*10,x,y+sy*26),fill=lime,width=3)
    for i,width in enumerate([3,2,6,2,3,6,2,4,2,6,3,2,5,2,3,4,2]):
        xx=95+i*12;d.rectangle((xx,1871,xx+width,1889),fill=white)
    tracking(d,(1025,1871),'MAKE YOUR CALL.',17,lime,3)
    return im

SPECS=[('A','neon-arcade','Neon Arcade','Dark, electric, a little arcade-cabinet energy.',neon),
       ('B','manga-club','Manga Club','Ink, halftone, and a punch of vermilion.',manga),
       ('C','after-hours','After Hours','Warm analog gradients and cinematic type.',after_hours),
       ('D','blueprint','Blueprint','Cobalt, acid yellow, and graphic precision.',blueprint)]
manifest=[]
for letter,slug,name,desc,maker in SPECS:
    im=maker()
    assert im.size==(1600,1900)
    path=OUT/f'{letter.lower()}-{slug}.png'
    im.save(path,optimize=True)
    manifest.append({'id':letter,'name':name,'description':desc,'path':str(path),'width':W,'height':H})

# Approval contact sheet, labels live outside the cards and are not part of the exports.
CW,CH=1800,2420
sheet=Image.new('RGB',(CW,CH),'#eeeae3');d=ImageDraw.Draw(sheet)
text(d,(60,42),'BINGO STUDIO / EXPORT CONCEPTS',28,'black','#26392f')
text(d,(60,88),'Same predictions. Four very different moods.',24,'regular','#6c7167')
text(d,(1738,49),'PREVIEWS ONLY',18,'mono','#6c7167',anchor='rt')
for j,(letter,slug,name,desc,maker) in enumerate(SPECS):
    x=60+(j%2)*870; y=155+(j//2)*1125
    d.rounded_rectangle((x,y,x+40,y+40),radius=10,fill='#26392f')
    text(d,(x+20,y+8),letter,23,'black','#ffffff',anchor='mt')
    text(d,(x+55,y+4),name,30,'black','#26392f')
    text(d,(x,y+52),desc,21,'regular','#6c7167')
    card=Image.open(OUT/f'{letter.lower()}-{slug}.png').resize((810,962),Image.Resampling.LANCZOS)
    sheet.paste(card,(x,y+100))
sheet.save(OUT/'theme-directions.png',optimize=True)
(OUT/'manifest.json').write_text(json.dumps({'concepts':manifest,'text_checks':BOXES},indent=2))
assert len(BOXES)==100
with zipfile.ZipFile(OUT/'bingo-theme-previews.zip','w',zipfile.ZIP_DEFLATED) as z:
    for m in manifest:z.write(m['path'],Path(m['path']).name)
    z.write(OUT/'theme-directions.png','theme-directions.png')
print(json.dumps({'rendered':len(manifest),'validated_cells':len(BOXES),'contact_sheet':str(OUT/'theme-directions.png'),'previews':[m['path'] for m in manifest]},indent=2))
