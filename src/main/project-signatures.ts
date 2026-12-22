/** A Unity project has sibling roots. Never combine markers across wrappers. */
export class ProjectSignatures {
  private roots=new Map<string,Set<string>>();
  found=false;
  add(raw:string):void {
    if(this.found||raw.length>4096)return;
    const name=raw.replace(/\\/g,'/').replace(/^(\.\/)+/,'').toLowerCase();
    if(/^(\/|[a-z]:)|(?:^|\/)\.\.(?:\/|$)|[\0\r\n]/.test(name))return;
    const match=/^((?:[^/]+\/){0,12}?)(assets|packages|projectsettings|library)(?:\/(.*))?$/.exec(name);
    if(!match)return;
    const [,root,folder,tail]=match;
    if(!this.roots.has(root)&&this.roots.size>=256)return;
    const flags=this.roots.get(root)??new Set<string>();
    this.roots.set(root,flags);
    flags.add(folder);
    if(folder==='packages'&&tail==='manifest.json')flags.add('manifest');
    if(folder==='projectsettings'&&tail==='projectversion.txt')flags.add('version');
    if(folder==='library'){
      if(/^packagecache\//.test(tail||''))flags.add('cache');
      if(/^(artifactdb|sourceassetdb|libraryformatversion\.txt|lastsceneManagerSetup\.txt)$/i.test(tail||''))flags.add('database');
    }
    this.found=flags.has('assets')&&flags.has('packages')&&flags.has('projectsettings')
      ||flags.has('manifest')&&flags.has('version')
      ||flags.has('cache')&&flags.has('database');
  }
}
