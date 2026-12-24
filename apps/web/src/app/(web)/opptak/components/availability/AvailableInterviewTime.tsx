import { Alert, Text } from "@dotkomonline/ui"

const LOW_AVAILABILITY_HOURS = 6

export const AvailableInterviewTime = ({ hours }: { hours: number }) => {
  if (hours >= LOW_AVAILABILITY_HOURS) {
    return null
  }

  return (
    <div role="status">
      <Alert status="warning" title={`Du har mindre enn ${LOW_AVAILABILITY_HOURS} timer tilgjengelig.`}>
        <Text size="sm">Åpne gjerne opp flere tider, så blir det lettere å finne en intervjutid.</Text>
      </Alert>
    </div>
  )
}
