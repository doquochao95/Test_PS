const { nativeImage } = require('electron');

const PIKA_B64 = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAA7EAAAOxAGVKw4bAAACoElEQVRYha2WL2zjMBTGv5xOWtgCKx0pHCwsLBz0WOCgxwbLzscCx2ZYWHaBgYGDgYVBp8KMZcgHHDtO/HdSP2ma2tjv+/m91+cAt5WY/pL149ZBKaVqz80kKKUKIhZYrNZHlaUAAPpk4JyH9q1No/FTSpAZxtEUMwK0FTAOaaVIyUAo0GI/I3Lt8SSzlRfBbLnFCMCIZah7oK0gxoGKcfDWWT8fByocsRb6aQHUEEII4CkTrNb02WSO3eO8dhwo8oKLtlrGGBqO/AHItzRyXBtADB3w9fmC338tCG0+9lwHZwR42MJp+ME5DnsAtR/ArI8YuvlDvqW4u3/Hn6cMBoS1JkWhXnAGXkNkWeZdmwpRPXPzIFr6Zzhe7E1jz/H1+QIhBGA0XNdI41RzALIUDimAbFOmQbQVsKfpxnnBcXf/jj2lrl/XYhBlm1KezgcByIYLGa3FCFQJnfKO1HVPFDv5f+jcdZ9qrCagF3Lt6RvFmTI0zPXGsef62bXgQNnjeKKW+dDM6z48d4g1iCbpDKzNXbo2DTaYzYeG49LLXlFD6XB073UFdqafEdnJ5iQE3OUwMxQ7xLd6QI3cNURMIYBoD3TN3IDfNVa6np0XXBBAtJU0n2pn3QcKTumNuQO9MXlP+BR8ITHMrRtvLeqZITF5S3A46povRrCp3aP/5EqvTK5x3QNA/G1FtJXMxPUMXHp3HygIWvrT7YPwzQENeDjOGfCN4VcWiRJQsAfqukZdy7cJfpbfuS6smIodsHt2v5U4SzCZLn42hBC01ZwFX6rXgJvSigtCiPa1AFzmPoi1TDNgHlyA7CMFYEJ8CwAAupN892aOjK4MvM+CACkQhBBcz/PnTWkbhBQsQSqIecJUc9M4CSAVJqJfhJB/vof/AbVIQHKsKdTcAAAAAElFTkSuQmCC';

function getIcon(size) {
    const img = nativeImage.createFromDataURL(`data:image/png;base64,${PIKA_B64}`);
    if (size && size !== 32) {
        return img.resize({ width: size, height: size });
    }
    return img;
}

module.exports = { getIcon };
