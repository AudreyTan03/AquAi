export const tilapiaDetection = async (imageUrl) => {
  const response = await fetch(
    "https://serverless.roboflow.com/infer/workflows/kk-kjlci/detect-and-classify-2",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: "yNUgdITLUP06682hIyhL",
        inputs: {
          image: {
            type: "base64",
            value: imageUrl.split(",")[1], // remove the "data:image/jpeg;base64," prefix
          },
        },
      }),
    }
  );

  const data = await response.json();
  console.log("Full Roboflow Response:", data);

  const firstOutput = data?.outputs?.[0] ?? data?.results?.[0] ?? null;
  const annotatedImage = firstOutput?.classification_label_visualization?.value
    ? `data:image/jpeg;base64,${firstOutput.classification_label_visualization.value}`
    : null;

  const firstPrediction = data?.outputs?.[0]?.output?.predictions?.[0];
  const size = data?.outputs?.[0]?.output2?.predictions?.[0];
  console.log("hello", data?.outputs?.[0]?.output2?.predictions?.[0]?.class);
  return {
    confidence: firstPrediction?.confidence ?? null,
    diagnosis: firstPrediction?.class ?? "Unknown",
    size: size?.class ?? "Unknown",
    annotatedImage,
  };
};

// Kangkong Detection
export const plantHealthDetection = async (imageUrl) => {
  const response = await fetch(
    "https://serverless.roboflow.com/infer/workflows/aquaponics-esbi4/custom-workflow-3",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: "ev6ADBU7kj3gMX5mdznG",
        inputs: {
          image: { type: "url", value: imageUrl }
        },
      }),
    }
  );

  const data = await response.json();
  console.log("Full Roboflow Response:", data);

  const firstOutput = data?.outputs?.[0] ?? null;

  return {
    predictions: firstOutput?.predictions?.predictions ?? [],
    annotatedImage: firstOutput?.bounding_box_visualization?.value
      ? `data:image/jpeg;base64,${firstOutput.bounding_box_visualization.value}`
      : null,
    imageUrl
  };
};
