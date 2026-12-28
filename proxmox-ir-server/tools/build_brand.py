"""Generate the original IR Console handset/beacon mark. Build-only dependency: Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw
import math
out=Path(__file__).resolve().parents[1]/'app/site/brand';out.mkdir(parents=True,exist_ok=True)
scale=4;im=Image.new('RGBA',(256*scale,256*scale));d=ImageDraw.Draw(im);svg=[]
def box(coords):return tuple(round(v*scale) for v in coords)
def circle(x,y,r,color):
    d.ellipse(box((x-r,y-r,x+r,y+r)),fill=color);svg.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>')
def rect(x,y,w,h,r,color):
    d.rounded_rectangle(box((x,y,x+w,y+h)),round(r*scale),fill=color);svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{color}"/>')
def wave(width,y,depth):
    pts=[(128+width*(i/32-.5),y+depth*(i/16-1)**2) for i in range(33)];color='#9cf0d1';d.line([box(p) for p in pts],fill=color,width=9*scale);svg.append('<polyline fill="none" stroke="'+color+'" stroke-width="9" points="'+' '.join(f'{x:.2f},{yy:.2f}' for x,yy in pts)+'"/>');
    for x,yy in [pts[0],pts[-1]]:circle(x,yy,4.5,color)
circle(128,128,128,'#103e42');wave(102,38,19);wave(58,62,11);rect(91,87,74,130,24,'#b7f5d8');circle(128,123,15,'#103e42');rect(108,154,14,8,4,'#103e42');rect(134,154,14,8,4,'#103e42');rect(108,174,40,8,4,'#103e42')
(out/'logo.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-labelledby="title"><title id="title">IR Console · infrared handset</title>'+''.join(svg)+'</svg>\n');
for n in [32,144,180,192,512]:im.resize((n,n),Image.Resampling.LANCZOS).save(out/f'icon-{n}.png',optimize=True)
im.save(out/'favicon.ico',sizes=[(16,16),(32,32),(48,48)])
for n in (144,192):
    icon=Image.open(out/f'icon-{n}.png');assert icon.size==(n,n) and icon.getpixel((0,0))[3]==0 and icon.getpixel((n//2,0))[3]>0
print('Created and verified round 144px integration and 192px company logos, plus SVG/touch/favicon assets.')
