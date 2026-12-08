# Pay-to-Merkle-Root support

This branch (`26-12-08-p2mr-shrincs-p521`, on top of v3.3.2) teaches the explorer about
Pay-to-Merkle-Root outputs (P2MR, [BIP 360]) with SHRINCS and P-521 keys, as the prototype node of
[portlandhodl/bitcoin] specifies them in its `doc/p2mr-pqc.md`. It is meant for the test networks
which run that node.

## What it shows

- **Output type.** `OP_2 <32 bytes>` outputs are `v2_p2mr` in the API (the node's
  `witness_v2_p2mr`), shown as **P2MR**. Addresses (`tb1z...`, `bc1z...`) are recognised.
- **Spends.** The witness of a P2MR input is annotated like a taproot script path spend: stack
  items, leaf script and control block (which has no internal key and no parity). A **P2MR spend**
  panel decodes it:
  - the leaf version: `0xc2`, the PQC leaf version, or `0xc4`, the ECC leaf version;
  - the keys of the leaf: SHRINCS (`0x01` + 48 bytes), hybrid SHRINCS + P-521 (`0x03` + 48 + 66
    bytes) or P-521 (66 bytes), for the `<KEY> OP_CHECKSIG` and `OP_CHECKSIGADD` threshold
    templates;
  - each signature: P-521 Schnorr, SHRINCS stateful (with the position of its one-time key) or
    stateless, their sizes and the sighash type;
  - warnings for a tree of a single leaf (spendable by anyone) and for undefined leaf versions.
- **Badges.** Transactions get `P2MR`, `PQC` and `ECC` badges, and the `P2MR` transaction flag
  drives a filter in the block views.
- **Script tree.** The address page draws the script tree of a P2MR address from the leaves its
  spends revealed, with the Merkle root at the top and no internal key.
- **Tripwire.** `GET /api/v1/p2mr/tripwire` relays the node's `getp2mrtripwireinfo`, and the
  page of the Tripwire address says whether it is armed or tripped.
- **Standardness.** P2MR spends follow the node's policy: an annex, a tree of a single leaf, an
  undefined leaf version and oversized stack items of the ECC leaf version are non-standard.

## What it does not do

- It does not verify signatures. It reads their encoding only.
- Difficulty and block time estimates still assume 2016-block periods of ten-minute blocks, which
  is wrong for a signet started with `-signetblocktime`.
- The Electrum backend reports balances only; funded and spent totals of an address stay at zero,
  as for any address with that backend.

## Running it

Build the two images from this branch and use them in place of the released ones:

```sh
docker/init.sh
docker buildx build --load -t mempool-p2mr/frontend ./frontend/
docker buildx build --load -t mempool-p2mr/backend \
  --build-context rustgbt=./rust --build-context backend=./backend ./backend/
```

The backend needs nothing new in its configuration. The node must be the one above for the
output type and the Tripwire endpoint; with any other node the explorer behaves as before.

[BIP 360]: https://github.com/bitcoin/bips/blob/master/bip-0360.mediawiki
[portlandhodl/bitcoin]: https://github.com/portlandhodl/bitcoin/blob/26-12-08-p2mr-shrincs-p521/doc/p2mr-pqc.md
