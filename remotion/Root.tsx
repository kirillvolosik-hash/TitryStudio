import React from "react";
import { Composition } from "remotion";
import { BeatVideo, BeatVideoProps, FPS, defaultProps } from "./BeatVideo";

export const Root: React.FC = () => (
  <Composition
    id="BeatVideo"
    component={BeatVideo}
    fps={FPS}
    width={defaultProps.width}
    height={defaultProps.height}
    durationInFrames={Math.round(defaultProps.duration * FPS)}
    defaultProps={defaultProps}
    calculateMetadata={({ props }: { props: BeatVideoProps }) => ({
      width: props.width,
      height: props.height,
      fps: props.fps ?? FPS,
      durationInFrames: Math.max(1, Math.round(props.duration * (props.fps ?? FPS))),
    })}
  />
);
