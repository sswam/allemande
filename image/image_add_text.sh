#!/usr/bin/env bash
# input.png output.png "Your text here"
# Add text with drop shadow to an image
# version: 0.1.2

# shellcheck disable=SC1007,SC2034

image-add-text() {
	local font= f="DejaVu-Sans"  # font name
	local size= s=36             # font point size
	local gravity= g=Southeast   # text gravity/position
	local color= c=white         # text color
	local blur= b=2              # shadow blur radius
	local offsetx= x=0          # x offset
	local offsety= y=0          # y offset
	local shadow= S=0.8          # shadow strength
	local tracking= t=0          # letter spacing as a decimal fraction of point size (e.g. 0.2 = 20% extra)

	eval "$(ally)"

	local input=${1:?input file required}
	local output=${2:?output file required}
	local text=${3:?text required}

	# ImageMagick -kerning takes extra pixels between characters
	local kerning
	kerning=$(printf '%s * %s\n' "$tracking" "$size" | bc)

	magick "$input" \
		\( -clone 0 -alpha transparent -fill "rgba(0,0,0,$shadow)" -font "$font" -pointsize "$size" -kerning "$kerning" -gravity "$gravity" -annotate "+${offsetx}+${offsety}" "$text" -blur "0x${blur}" \) \
		\( -clone 0 -alpha transparent -fill "$color" -font "$font" -pointsize "$size" -kerning "$kerning" -gravity "$gravity" -annotate "+${offsetx}+${offsety}" "$text" \) \
		-flatten "$output"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
	image-add-text "$@"
fi
