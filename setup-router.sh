#!/bin/sh
# Adds an open visitor Wi-Fi to an OpenWrt router. Visitors reach only the Raspberry Pi, never the show network.
# On the router:  sh setup-router.sh <IP of the Pi> [Wi-Fi name]     Remove it again:  sh setup-router.sh undo
# Touches only its own settings, all named unity*. Existing Wi-Fi and services stay.
set -eu
PI=${1:-} NAME=${2:-unity}
case $PI in undo) ;; *[!0-9.]*|'') echo "Usage: sh setup-router.sh <IP of the Pi> [Wi-Fi name]   or   undo"; exit 1 ;; esac

radios=$(uci show wireless | sed -n "s/^wireless\.\([^.=]*\)=wifi-device$/\1/p")
for s in network.unity_br network.unity dhcp.unity_dns dhcp.unity firewall.unity firewall.unity_dns firewall.unity_dhcp firewall.unity_pi; do uci -q delete $s || true; done
for r in $radios; do uci -q delete wireless.unity_$r || true; done
uci -q del_list dhcp.@dnsmasq[0].notinterface=unity || true

if [ "$PI" != undo ]; then
  uci batch <<UCI
set network.unity_br=device
set network.unity_br.type=bridge
set network.unity_br.name=br-unity
set network.unity=interface
set network.unity.proto=static
set network.unity.device=br-unity
set network.unity.ipaddr=10.77.0.1
set network.unity.netmask=255.255.252.0
add_list dhcp.@dnsmasq[0].notinterface=unity
set dhcp.unity_dns=dnsmasq
add_list dhcp.unity_dns.interface=unity
add_list dhcp.unity_dns.notinterface=loopback
add_list dhcp.unity_dns.address=/#/$PI
set dhcp.unity_dns.noresolv=1
set dhcp.unity_dns.leasefile=/tmp/dhcp.leases.unity
set dhcp.unity=dhcp
set dhcp.unity.instance=unity_dns
set dhcp.unity.interface=unity
set dhcp.unity.start=10
set dhcp.unity.limit=900
set dhcp.unity.leasetime=1h
set firewall.unity=zone
set firewall.unity.name=unity
add_list firewall.unity.network=unity
set firewall.unity.input=REJECT
set firewall.unity.output=ACCEPT
set firewall.unity.forward=REJECT
set firewall.unity_dns=rule
set firewall.unity_dns.name=unity-dns
set firewall.unity_dns.src=unity
set firewall.unity_dns.proto='tcp udp'
set firewall.unity_dns.dest_port=53
set firewall.unity_dns.target=ACCEPT
set firewall.unity_dhcp=rule
set firewall.unity_dhcp.name=unity-dhcp
set firewall.unity_dhcp.src=unity
set firewall.unity_dhcp.proto=udp
set firewall.unity_dhcp.dest_port=67
set firewall.unity_dhcp.target=ACCEPT
set firewall.unity_pi=rule
set firewall.unity_pi.name=unity-pi
set firewall.unity_pi.src=unity
set firewall.unity_pi.dest=lan
set firewall.unity_pi.dest_ip=$PI
set firewall.unity_pi.proto=tcp
set firewall.unity_pi.dest_port=80
set firewall.unity_pi.target=ACCEPT
UCI
  for r in $radios; do
    uci set wireless.unity_$r=wifi-iface
    uci set wireless.unity_$r.device="$r"
    uci set wireless.unity_$r.mode=ap
    uci set wireless.unity_$r.network=unity
    uci set wireless.unity_$r.ssid="$NAME"
    uci set wireless.unity_$r.encryption=none
    uci set wireless.unity_$r.isolate=1
  done
fi
uci commit
service network reload; service dnsmasq restart; service firewall restart; wifi reload
echo "Done."
