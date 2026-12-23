---
name: cloud-network
description: Lay out a cloud network with VPC, public and private subnets, gateways and NAT.
---
1. Ask for the provider, regions or availability zones, what must be reachable from the internet, and IPv4 or IPv6, if unknown.
2. Frames: the VPC is the outer frame, named with its CIDR ("VPC 10.0.0.0/16"). Inside it one frame per subnet, named with role and CIDR ("Public 10.0.0.0/24", "Private app 10.0.10.0/24", "Private data 10.0.20.0/24"), stacked or side by side, never overlapping. Give public subnets style.stroke var(--color-subnet-public).
3. Placement: internet and net.igw outside or at the edge of the VPC; net.lb and net.nat in public subnets; compute in private app subnets; data stores in private data subnets; net.routes and net.sg beside what they govern.
4. Arrows show traffic direction: inbound solid, egress through NAT dashed. Label with ports.
5. Make the frames generous: at least 320 wide and 160 tall per subnet, so members fit inside with room.
6. Reply with the route table entries and security group rules as a short table, and note single-AZ risks and NAT cost.
Good output: nothing private has a public route, databases accept traffic only from the app tier.
