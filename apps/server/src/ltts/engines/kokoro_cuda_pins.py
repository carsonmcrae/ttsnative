# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Pin the optional Windows Kokoro CUDA runtime files.
Scope: Allowed wheels, source URLs, SHA-256 digests and documented download sizes.
Does NOT belong: Download execution or engine preferences.

Official Windows x64 CUDA wheel pins for the optional Kokoro worker."""

from ltts.modelstore.store import Artifact, ArtifactFile

PYPI_FILES = "https://files.pythonhosted.org"
ONNX_VERSION = "1.32.0"
PACK_VERSION = "onnxruntime-1.32.0-cuda13-v1"
DISK_BYTES = 2_003_523_393  # installed payload measured from the verified ZIP directory entries
CUDA_WHEELS = Artifact(
    id=PACK_VERSION,
    engine="kokoro",
    label="Kokoro NVIDIA CUDA runtime",
    source="https://pypi.org/project/onnxruntime-gpu/1.32.0/",
    license="MIT (ONNX Runtime) and NVIDIA CUDA/cuDNN software licenses",
    files=(
        ArtifactFile(
            "onnxruntime_gpu-1.32.0-cp312-cp312-win_amd64.whl",
            PYPI_FILES
            + "/packages/ee/3b/6ce3c2548db5f8f3e639373640fa7f7fcdbcbce7b754971c0b293ab105b5/"
            + "onnxruntime_gpu-1.32.0-cp312-cp312-win_amd64.whl",
            157_765_830,
            "d8bc5d7668872889d605c1e7253581e021db7dea41a142ad2ab78d6d96f3f289",
        ),
        ArtifactFile(
            "nvidia_cuda_runtime-13.0.96-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/b7/94/6b867483bec07da24ffa32736c79fabb94ef3a7af4d787a9d4a974868576/"
            + "nvidia_cuda_runtime-13.0.96-py3-none-win_amd64.whl",
            2_927_037,
            "f79298c8a098cec150a597c8eba58ecdab96e3bdc4b9bc4f9983635031740492",
        ),
        ArtifactFile(
            "nvidia_cuda_nvrtc-13.0.88-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/4a/af/345fedb9f4c76c84ab4fa445b36bd4048a4d9db60e6bc76b4f913ff4b852/"
            + "nvidia_cuda_nvrtc-13.0.88-py3-none-win_amd64.whl",
            76_807_835,
            "6bcd4e7f8e205cbe644f5a98f2f799bef9556fefc89dd786e79a16312ce49872",
        ),
        ArtifactFile(
            "nvidia_cublas-13.0.2.14-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/f3/91/bda39230b7a4c102bb724c21b50823efc63544490a885fea0b604911c0ab/"
            + "nvidia_cublas-13.0.2.14-py3-none-win_amd64.whl",
            401_887_280,
            "5f7a90456b1392db60e28719547ba6e00696bfa81304b6887cf287f9edf2c1d7",
        ),
        ArtifactFile(
            "nvidia_cufft-12.0.0.61-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/85/b2/f8af21a2ed1beed337a6a02c5a28aeb85441f4d578ec3d529543c775ea4b/"
            + "nvidia_cufft-12.0.0.61-py3-none-win_amd64.whl",
            213_342_123,
            "2abce5b39d2f5ae12730fb7e5db6696533e36c26e2d3e8fd1750bdd2853364eb",
        ),
        ArtifactFile(
            "nvidia_curand-10.4.0.35-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/99/27/72103153b1ffc00e09fdc40ac970235343dcd1ea8bd762e84d2d73219ffa/"
            + "nvidia_curand-10.4.0.35-py3-none-win_amd64.whl",
            55_242_481,
            "65b1710aa6961d326b411e314b374290904c5ddf41dc3f766ebc3f1d7d4ca69f",
        ),
        ArtifactFile(
            "nvidia_cudnn_cu13-9.28.1.4-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/48/9c/26e6bdd31c97c389aa565b49c916be0dec17dd61dad6cd33fee286d1b946/"
            + "nvidia_cudnn_cu13-9.28.1.4-py3-none-win_amd64.whl",
            407_065_099,
            "73d874c6bd8a1c75ca040228f77c4e163efe9bab3b65bd85914e2b7334ac68ee",
        ),
        ArtifactFile(
            "nvidia_nvjitlink-13.0.88-py3-none-win_amd64.whl",
            PYPI_FILES
            + "/packages/e4/01/07530b0e37546231052e30234540289c42eaffa486f1a34a87fed340157b/"
            + "nvidia_nvjitlink-13.0.88-py3-none-win_amd64.whl",
            36_035_115,
            "634e96e3da9ef845ae744097a1f289238ecf946ce0b82e93cdce14b9782e682f",
        ),
    ),
)
