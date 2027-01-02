# TTSNative 2.13.0 packaged Windows trial

On 2027-01-02 UTC, we installed a test-signed copy of the 2.13.0 MSIX in a disposable,
offline Windows 11 guest. The [protected build](https://github.com/carsonmcrae/ttsnative/actions/runs/53235268868)
produced the original on attempt 1 from `1b7084606973c0a813727abd62ef458101f2c1aa`.
The test certificate stayed in the guest. We kept the original package unchanged.

| Item                    | Result                                                             |
| ----------------------- | ------------------------------------------------------------------ |
| Original MSIX SHA-256   | `2b556cb5ef58ada6658b5e1fb1f6939029fb11e01292d1f196b478f07b06604f` |
| Guest test copy SHA-256 | `7ad31ae153aa12443d384e5da9d5c12a42ec9c392f60bdc530eb6b09652d3538` |
| Installed full name     | `CarsonMcRae.TTSNative_2.13.0.0_x64__ecs8pz4eqe1py`                |
| Signature kind          | Developer                                                          |

All 44 checks passed. The signed copy matched all 6,746 payload files and the installed
runtime matched all 6,741 files in the attested inventory. The bundled voice generated
a 148,204-byte WAV offline. The app reopened imported documents after a native restart.
Closing the app stopped its backend. We shut down the guest with the test copy retained.

The [production run](https://github.com/carsonmcrae/ttsnative/actions/runs/53245553860)
promoted the original unsigned package. We downloaded the artifact and confirmed its
SHA-256 matched the candidate.

This exercise covered installation and operation in a test environment. No package was
submitted to Partner Center, and the existing Microsoft Store review was left in place.
