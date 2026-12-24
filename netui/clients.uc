// Extend the authenticated bridge reply without exposing any packet data.
const fs = require('fs');
function enrich(hosts) {
    const names = {};
    for (let line in split(fs.readfile('/tmp/dhcp.leases') ?? '', '\n')) {
        const fields = split(line, ' ');
        if (length(fields[1]) == 17 && fields[3] && fields[3] != '*')
            names[lc(fields[1])] = substr(fields[3], 0, 128);
    }
    try {
        const db = require('uci').cursor();
        db.foreach('dhcp', 'host', function(host) {
            if (!host.name || !host.mac) return;
            const macs = type(host.mac) == 'array' ? host.mac : split(host.mac, ' ');
            for (let mac in macs)
                if (length(mac) == 17) names[lc(mac)] = substr(host.name, 0, 128);
        });
    } catch(e) {}
    const dir = '/var/run/netui-lan/';
    let wired = null;
    try {
        fs.writefile(dir + 'request', '1');
        const data = fs.readfile(dir + 'sample');
        if (data) wired = json(data);
    } catch(e) {}
    return { hosts, names, wired };
}
return { enrich };
