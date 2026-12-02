# Draft reply to Discussion #78

Thanks for sharing the NVIDIA Kokoro tests and describing what reading felt like on your i7-3770.
Your suggestion led to an optional NVIDIA runtime in **Settings → Engines & models**. The app
checks the card and driver first. The runtime stays inside TTSNative’s own data folder, and CPU
reading remains available. Kokoro CUDA requires Windows, an NVIDIA GPU with compute capability
7.5 or newer, and driver 580 or newer.

On an RTX 3080, five uncached renders of the same sentence had median warm times of about 0.775 s
on CPU and 0.190 s on CUDA. The first CUDA request took longer while the worker started and checked
the model. The app also recovered to CPU when the CUDA worker couldn’t start. I haven’t tested
that configuration on an i7-3770.

Once the update is out, I’d be interested in hearing how ordinary reading and playback during an
export feel on your setup. If the install or fallback gives you trouble, the card and driver version
plus the device and status shown in Engines & models would help me follow up.
