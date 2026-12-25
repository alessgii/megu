// En arcade el archivo no se llama como el juego: a qué título y año corresponde cada uno.
// Los nombres son los de los conjuntos de FBNeo; los títulos, los del catálogo de portadas.
const table = `
2020bb|2020 Super Baseball|1991
3countb|3 Count Bout|1993
alpham2|Alpha Mission II|1991
androdun|Andro Dunos|1992
aodk|Aggressors of Dark Kombat|1994
aof|Art of Fighting|1992
aof2|Art of Fighting 2|1994
aof3|Art of Fighting 3 - The Path of the Warrior|1996
bangbead|Bang Bead|2000
bjourney|Blue's Journey|1990
blazstar|Blazing Star|1998
breakers|Breakers|1996
breakrev|Breakers Revenge|1998
bstars|Baseball Stars Professional|1990
bstars2|Baseball Stars 2|1992
burningf|Burning Fight|1991
crsword|Crossed Swords|1991
ctomaday|Captain Tomaday|1999
cyberlip|Cyber-Lip|1990
doubledr|Double Dragon|1995
eightman|Eight Man|1991
fatfursp|Fatal Fury Special|1993
fatfury1|Fatal Fury - King of Fighters|1991
fatfury2|Fatal Fury 2|1992
fatfury3|Fatal Fury 3 - Road to the Final Victory|1995
fbfrenzy|Football Frenzy|1992
flipshot|Battle Flip Shot|1998
galaxyfg|Galaxy Fight - Universal Warriors|1995
ganryu|Ganryu|1999
garou|Garou - Mark of the Wolves|1999
gpilots|Ghost Pilots|1991
gururin|Gururin|1994
karnovr|Karnov's Revenge|1994
kabukikl|Far East of Eden - Kabuki Klash|1995
kizuna|Kizuna Encounter - Super Tag Battle|1996
kof94|The King of Fighters '94|1994
kof95|The King of Fighters '95|1995
kof96|The King of Fighters '96|1996
kof97|The King of Fighters '97|1997
kof98|The King of Fighters '98 - The Slugfest|1998
kof99|The King of Fighters '99 - Millennium Battle|1999
kof2000|The King of Fighters 2000|2000
kof2001|The King of Fighters 2001|2001
kof2002|The King of Fighters 2002|2002
kof2003|The King of Fighters 2003|2003
kotm|King of the Monsters|1991
kotm2|King of the Monsters 2 - The Next Thing|1992
lastblad|The Last Blade|1997
lastbld2|The Last Blade 2|1998
lbowling|League Bowling|1990
lresort|Last Resort|1992
magdrop2|Magical Drop II|1996
magdrop3|Magical Drop III|1997
maglord|Magician Lord|1990
matrim|Matrimelee|2002
mslug|Metal Slug - Super Vehicle-001|1996
mslug2|Metal Slug 2 - Super Vehicle-001/II|1998
mslug3|Metal Slug 3|2000
mslug4|Metal Slug 4|2002
mslug5|Metal Slug 5|2003
mslugx|Metal Slug X - Super Vehicle-001|1999
mutnat|Mutation Nation|1992
nam1975|NAM-1975|1990
ncombat|Ninja Combat|1990
ncommand|Ninja Commando|1992
neobombe|Neo Bomberman|1997
neocup98|Neo-Geo Cup '98 - The Road to the Victory|1998
neodrift|Neo Drift Out - New Technology|1996
neomrdo|Neo Mr. Do!|1996
nitd|Nightmare in the Dark|2000
ninjamas|Ninja Master's - haoh-ninpo-cho|1996
overtop|Over Top|1996
panicbom|Panic Bomber|1994
pbobblen|Puzzle Bobble|1994
pbobbl2n|Puzzle Bobble 2|1995
preisle2|Prehistoric Isle 2|1999
pspikes2|Power Spikes II|1994
pulstar|Pulstar|1995
puzzldpr|Puzzle De Pon! R!|1997
puzzledp|Puzzle De Pon!|1995
ragnagrd|Ragnagard|1996
rbff1|Real Bout Fatal Fury|1995
rbff2|Real Bout Fatal Fury 2 - The Newcomers|1998
rbffspec|Real Bout Fatal Fury Special|1996
roboarmy|Robo Army|1991
rotd|Rage of the Dragons|2002
s1945p|Strikers 1945 Plus|1999
samsho|Samurai Shodown|1993
samsho2|Samurai Shodown II|1994
samsho3|Samurai Shodown III|1995
samsho4|Samurai Shodown IV - Amakusa's Revenge|1996
samsho5|Samurai Shodown V|2003
samsh5sp|Samurai Shodown V Special|2004
savagere|Savage Reign|1995
sdodgeb|Super Dodge Ball|1996
sengoku|Sengoku|1991
sengoku2|Sengoku 2|1993
sengoku3|Sengoku 3|2001
shocktr2|Shock Troopers - 2nd Squad|1998
shocktro|Shock Troopers|1997
socbrawl|Soccer Brawl|1991
spinmast|Spin Master|1993
ssideki|Super Sidekicks|1992
ssideki2|Super Sidekicks 2 - The World Championship|1994
ssideki3|Super Sidekicks 3 - The Next Glory|1995
strhoop|Street Hoop|1994
superspy|The Super Spy|1990
svc|SNK vs. Capcom - SVC Chaos|2003
tophuntr|Top Hunter - Roddy & Cathy|1994
tpgolf|Top Player's Golf|1990
trally|Thrash Rally|1991
turfmast|Neo Turf Masters|1996
twinspri|Twinkle Star Sprites|1996
viewpoin|Viewpoint|1992
wakuwak7|Waku Waku 7|1996
wh1|World Heroes|1992
wh2|World Heroes 2|1993
wh2j|World Heroes 2 Jet|1994
whp|World Heroes Perfect|1995
wjammers|Windjammers|1994
zedblade|Zed Blade|1994
zupapa|Zupapa!|2001`;
export type Arcade = { set: string; title: string; year: number };
const sets = new Map(
  table
    .trim()
    .split("\n")
    .map((l) => {
      const [set, title, year] = l.split("|");
      return [set, { set, title, year: Number(year) }] as [string, Arcade];
    }),
);
// Una versión lleva el nombre de la original y una o dos letras más: kof98h, mslug3h, samsho2k.
export function arcade(file: string) {
  const bare = file.toLowerCase().replace(/\.[^.]+$/, "");
  return (
    sets.get(bare) || sets.get(/^(.*?\d)[a-z]{1,2}$/.exec(bare)?.[1] || "")
  );
}
