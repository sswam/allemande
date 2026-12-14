#!/bin/bash -e
cd /home/sam/soft-ai/stable-diffusion-webui-forge-neo/models
vmtouch -dl Stable-diffusion/kroma-v0.3.1-turbo-opd-W8A8.safetensors text_encoder/qwen3vl_4b_fp8_scaled.safetensors VAE/wan21-vae.safetensors
