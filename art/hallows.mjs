// Reusable 32 px scenery for the estate. Transparent pixels keep doorways and actors visible.
export function paintHallows({ frame, anim, grid, rect, line, dot }) {
  const still = (name, x, y, rows) => frame(name, [grid(x, y, rows)]);
  const pumpkin = [
    '..............wwm', '.............wywm...tt', '............wywm..ttmt', '.....aaaooo.ywwm.mmm',
    '...aoOOgOOOoOOooOoooaa', '..aOOOggOOOgOOOgOoOOooa', '.aOOgOgOOOOgOOOgOooOOooa',
    'aOOgOOOOkOOgOOOgOkOOOoooa', 'aOOgOOOkgkOgOOOOkGkOOOooa', 'aOOgOOkgGgkOOOOkgGgkOOooa',
    'aOOgOkkkkkkOOOkOkkkkkOooa', 'aOOgOOggOOOOkGkOOOooOOooa', 'aoOgOOOOOOOkkkkkOOooOOooa',
    'aoOgOkkOOOkOOOOkOOOkkOooa','aoOgOkgkOkgkkkkkgOkgkOooa','.aoOOOkgkgGGggGGgkgkOooa',
    '.aoOOOOkkkggkkggkkkOOooa','..aOOoOOOkkkkkkkOOoooa','...aoooOOOooOoooOooaa',
    '.....aaaooooooooaaa',
  ];
  const plinth = [
    line(3,26,16,21,'h'), line(16,21,29,26,'s'),
    rect(3,26,27,3,'s'), rect(4,27,25,2,'d'), rect(7,29,19,1,'k'),
    line(3,26,15,30,'h'), line(16,30,29,26,'n'),
  ];
  anim('harvestIdol', [0,1,2,3].map(i => {
    const rows = pumpkin.map(row => i === 2 ? row.replaceAll('G','g') : row);
    return frame('harvestIdol'+i, [...plinth, grid(3,4,rows), dot(25,5-i,'O')], [340,240,150,290][i]);
  }));

  still('skullReliquary', 3, 1, [
    '............h', '...........hlh','..........hllsh','.........hssddsh',
    '.......hhllhhssshh','.....hhlWWWlllhhssh','....hlWWWWWWllllhssh',
    '...hlWWWllWWWWlllhssh','..hlWWWWWWWWWWllllhssh','..hWWWWWWWWWWWWlllhssh',
    '.hlWWWWWWWWWWWWlllhssh','.hWWWWWWWWWWWWWlllhssh','.hWllkkklWWlkkkklhhssh',
    '.hWlkkkkkWWkkkkkklhssh','..llkppklllkkppklhhss','..hllkklWWllkkkllhsss',
    '...hlllllkklllllhsss','....hlllkddklllhsss','....hllWlWWlWllhss',
    '.....hlWlWWlWlhss','...hhssssssssssshhh','.hllhhhhhhhhhhhhhssh',
    '..hssddsshssddssdss','..hsd..dsdd..dsddss','..hsd..dsdd..dsddss',
    '.hhsshhdssshhdssssh','hllllhhhhhhsshhhhhsh','shhhhhssssssssssddds','..ddddddddddddddddd',
  ]);
  still('witchHutch', 2, 2, [
    '...................p','..................pPp','.................pPvp','................ppPvp',
    '...............pPvvvp','......www....ppPpvvvp','....wwywyww.pPPppOggppp','..wwyywwwwwpppppOOggpppp',
    '.yywwwwwwwwkkppppppppppkk','ywwwwwwwwwwyykkkwwwwwkk','wywkkkiikwkwkwkkkwyww',
    'wywkkTTtkkwkwkpgkwyww','wywktTTTtkwkwkPPkwyww','wyyggyyyyggyyyyyyyyww',
    'wywkkkWWWllhkkkkkwyww','wywkkWkkWkklkkWkkwyww','wywkkllkWkllkWWWkwyww',
    'wywkkklWWWlkkkWkkwyww','wyyyyyyyyyyyyyyyyyyww','wywwwwwwwgwwwwwwwwwdw',
    'wywwwwwwwwwwwwwwwwwdw','wwdddwwwwwwwwwwwwdddw','www..............www',
  ]);
  still('boneCoffer', 2, 4, [
    '.............yyyyy','..........yyygggyww','........yyggyyyyyyww','.....yygggyywwwwywwdw',
    '...yyggyywwwllllwwdddw','.yyggyywwwllWWWWllwdddw','yggyywwwllWWkkkWkWwdddw',
    'yyywwwwwlWkkWkkWWlwddd','wywwwwwwwlWWWkWWlwwddd','wywwwwwwwllWlWlwwwwdd',
    'wywwggwwwwwwwwwwwwwdd','wywgyyggwwwwwwwwwdddw','wyywwwwyggwwwkkdddw',
    'wywwwwwwyyggkssddw','wwwwwwwwwwkkssddw','..wwwwwwkkssddw','....wwkkssddw','......ssddw',
  ]);
  still('lunarDial', 4, 1, [
    '........ggg','......gGg','....ggGg','...gGGg','..gGGg','..gGgg.....g','..gGgg.......G',
    '..gGGg......gG','...gGGgg..ggGg','....ggGGGGGgg','......ggggg','........Oy',
    '.....yyhOshyy','....yh..Os..hy','...yh..hOs...hy','...wh.h.Osh..yw',
    '....ww..Osh.yw','.....wyyOsyyw','.......yOsy','.......hhs','......hllss',
    '.....hllhssh','...hhllhhssshh','.hhllhhhhsssssdd','..shhhhhssssddd','....ssssdddd',
  ]);
  still('harvestGate', 1, 7, [
    '..............g','.............Ogo','............wOOow','...........whggshw','.........hllhssdhsh',
    '...h....hllhdkkddhsh....h','..hsh..hlhdd....ddhsh..hsh','..hsdhhhhd........dshhhssh',
    '..hsdshhd..........dshsdsh','..hshshd............dhshsh','..hsdsh..............hsdsh',
    '..hsdsh..............hsdsh','..hsdsh..............hsdsh','..hsdsh..............hsdsh',
    '..hsdsh..............hsdsh','..hsdsh..............hsdsh','..hsdsh..............hsdsh',
    '..hsdsh..............hsdsh','.hllhssh............hllhssh','.shhsssd............shhsssd',
  ]);
  const post = [
    '......lllwwwwww','....hlhwwwwwwwwww','...hsd.........ww','...hsd..........w',
    '...hsd.........hh','...hsd........hyyh','...hsd.......hyyyyh',
    '...hsd.......wGGgOw','...hsd.......wgGgOw','...hsd.......wgGgOw','...hsd.......wOggow',
    '...hsd.......hwwwwh','...hsd........hyyh','...hsd.........h','...hsd',
    '...hsd','...hsd','...hsd','..hhssh','.hllsssh','..ssssdd',
  ];
  anim('emberPost', [0,1,2].map(i=> frame('emberPost'+i,[grid(5,5,post.map(row =>
    i === 1 ? row.replaceAll('G','g') : row))], [480,170,310][i])));
  still('ironFence', 2, 8, [
    '..h.......h.......h','..lh......lh......lh','.hlsh....hlsh....hlsh','..hs......hs......hs',
    '..hs......hs......hs','..hshh....hs......hs','..hs..hhhhhshhh...hs','..hs......hs...hhhhshh',
    '..hs......hs......hs..hhh','..hs......hs......hs','..hs......hs......hs','..hh......hs......hs',
    '..dd......hh......hs','..........dd......hh','..................dd',
  ]);
  still('crookedYew', 0, 0, [
    '...............y...........w','....w.........ww.........ww','....w.........w.....y...ww',
    '....ww......yww....ww..ww...y','.....ww.....ww......wwww...ww','..w...www..ww.......wwwwwww',
    '..ww...wwwww........wwww','...www...wwww.......www','.....ww...wwww.....ww',
    '.y.....ww..wwww..www','..ww....wwwwwwwwww','...wwwww..wwwwwww......w',
    '......wwwwwywwww.....ww','.........wywwww...wwww','...w.....ywbbwwwww',
    '....wwwwwywbwwww','.......ywwbbww','........ywbbww','.......yywbbww',
    '.......ywwbbww','........ywbbw','........ywwbww','.........ywbbww',
    '........yywbbww','.......yywwbbww','.....yyywwbbbwww','...www....bb..www','..ww......b.....ww',
  ]);
  still('manorSilhouette', 0, 0, [
    '.........n...............n','.........n..............nn','........ndn.............nn',
    '.......nddnn...........nnnn','.......nndnn.......n...nddn','......nnddnnn...s..n..nnddnn',
    '.....nnnddnnnn..n..n..nnddnn','.......nddnn...nnn....ndddnn','.......nHddn..nndnn...ndHdnn',
    '.......nddnn.nndddnn..ndddnn','......nnddnnnndddddnnnndddnn','.....nndddnnndddddddnnndddnn',
    '....nndddnnndddddddddnnnddnn','...nndddnnndddddddddddnnndnn','..nnnddnnnnndddddddddddnnnnnn',
    '.nnnnnnnnndndddddddddddndddnnn','ndddddddnddndddnHndddddnddddnn','nddHndddnddndddnHndddddndHddnn',
    'nddHndddnddndddddddddddndHddnn','ndddddddnddndddnnndddddnddddnn','nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn',
    'nddHnddHnddnddnnHnnddddndHddnn','nddHnddHnddnddnHHHnddddndHddnn','ndddddddnddnddnHHHnddddnddddnn',
    'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn',
  ]);
  still('nightBat', 3, 8, ['k...................k','kkk...............kkk','.kkkk...k.k.....kkkk',
    '..kkkkk.kkk...kkkkk','...kkkkkkkkkkkkkkk','....kk..kkkkk..kk','.....k...kkk...k','..........k']);
  const disk = (x, y, w, h, color) => ({ op: 'ellipse', x, y, w, h, color });
  frame('harvestMoon', [
    disk(2,2,28,28,'o'), disk(2,1,27,27,'O'), disk(3,2,24,24,'g'),
    disk(6,5,5,3,'O'), disk(5,8,2,2,'O'), disk(16,4,3,2,'O'),
    disk(18,14,5,4,'O'), disk(21,18,2,2,'O'), disk(9,18,3,2,'O'),
    line(9,3,14,2,'G'), line(4,12,4,16,'G'), line(15,27,20,25,'O'),
  ]);
  for (const side of ['left','right']) {
    const mirror = col => side === 'left' ? col : 31-col;
    const stone = [];
    for(let col=0; col<16; col++) {
      const x=mirror(col), top=12-Math.floor(col/2);
      stone.push(rect(x,top,1,13,side==='left'?'s':'D'),dot(x,top,'h'),
        dot(x,top+1,'E'),dot(x,top+11,'n'),dot(x,top+12,'k'));
      const arch = Math.abs(col-8);
      if(arch<=4) {
        const y=top+2+Math.ceil(arch/2);
        stone.push(rect(x,y,1,top+11-y,arch===4?'h':'n'));
        if(arch<3)stone.push(rect(x,y+1,1,top+9-y,arch===0?'d':side==='left'?'H':'o'));
      }
    }
    frame('chapelWall'+side,stone);
  }
  for(let i=0; i<3; i++){
    const soil=[];
    for(let row=0;row<16;row++){
      const half=2*(row<8?row+1:16-row);
      soil.push(rect(16-half,8+row,2*half,1,i===0?'n':'D'));
    }
    soil.push(line(7,16,12,14,'d'),line(13,18,18,20,'n'),dot(22,15,'s'));
    if(i===2)soil.push(line(9,15,12,16,'H'),dot(10,15,'o'),line(16,17,18,16,'w'));
    frame('leafLoam'+i,soil);
  }
  for (const [name,base,edge,thread] of [
    ['oxbloodRunner','a','o','H'], ['ritualSlate','D','E','h'],
    ['cryptWater','m','D','t'],
  ]) {
    const ops=[];
    for (let row=0; row<16; row++) {
      const half=2*(row<8?row+1:16-row);
      ops.push(rect(16-half,8+row,2*half,1,base));
    }
    ops.push(line(1,15,15,8,edge),line(16,23,30,16,edge));
    if (name==='oxbloodRunner') {
      ops.push(line(4,16,17,9,thread),line(14,22,27,15,thread),
        dot(15,15,'o'),dot(16,16,'o'));
    } else if (name==='cryptWater') {
      ops.push(line(8,15,12,13,thread),line(16,18,22,15,thread),dot(14,14,'t'));
    } else {
      ops.push(line(4,16,15,21,'E'), line(15,21,23,17,thread),dot(25,16,thread));
    }
    frame(name,ops);
  }
  // Broken pavers run across the corridor. The amber details are leaves.
  for (let i=0; i<3; i++) {
    const ops=[];
    for(let row=0;row<16;row++){
      const half=2*(row<8?row+1:16-row);
      ops.push(rect(16-half,8+row,2*half,1,row<8?'D':'n'));
    }
    ops.push(line(1,15,15,8,'s'),line(16,8,29,14,'E'),line(1,16,15,23,'k'),
      line(16,23,30,16,'k'),line(6,13,21,20,'n'),line(8,13,22,19,'E'),
      line(14,16,23,12,'n'),line(16,16,24,12,'s'),dot(10+i*3,16+i%2,'H'));
    if(i===1)ops.push(line(20,17,23,16,'o'),dot(21,16,'O'));
    frame('processionStone'+i,ops);
  }
}
