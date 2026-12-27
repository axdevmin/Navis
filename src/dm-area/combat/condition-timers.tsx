import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { Stepper } from "../../stepper";
import { ConditionIcon, resolveConditions } from "../../token-conditions";
import { useErrorToast } from "../../hooks/use-error-toast";
import { MAX_CONDITION_TURNS } from "../../../server/combat-turns";
import { conditionTimers_SetMutation } from "./__generated__/conditionTimers_SetMutation.graphql";

const SetMutation = graphql`
  mutation conditionTimers_SetMutation($input: CombatSetConditionTimerInput!) {
    combatSetConditionTimer(input: $input) {
      updatedMap {
        id
        combat {
          participants {
            id
            conditionTimers {
              conditionId
              remaining
            }
          }
        }
      }
    }
  }
`;

const formatTurns = (turns: number) =>
  turns === 0 ? "Sans limite" : `${turns} tour${turns > 1 ? "s" : ""}`;

/** Combien de temps durent les états d'un participant. */
export const ConditionTimers = (props: {
  mapId: string;
  participantId: string;
  conditions: ReadonlyArray<string>;
  timers: ReadonlyArray<{
    readonly conditionId: string;
    readonly remaining: number;
  }>;
}): React.ReactElement | null => {
  const [setTimer] = useMutation<conditionTimers_SetMutation>(SetMutation);
  const showError = useErrorToast();
  const conditions = resolveConditions(props.conditions);
  if (conditions.length === 0) return null;
  return (
    <Container>
      <List>
        {conditions.map((condition) => (
          <li key={condition.id}>
            <Dot style={{ background: condition.color }}>
              <ConditionIcon condition={condition} size={12} color="#141416" />
            </Dot>
            <span>{condition.label}</span>
            <Stepper
              label={`Durée de « ${condition.label} »`}
              min={0}
              max={MAX_CONDITION_TURNS}
              value={
                props.timers.find((timer) => timer.conditionId === condition.id)
                  ?.remaining ?? 0
              }
              format={formatTurns}
              onChange={(turns) => {
                setTimer({
                  variables: {
                    input: {
                      mapId: props.mapId,
                      participantId: props.participantId,
                      conditionId: condition.id,
                      turns: turns === 0 ? null : turns,
                    },
                  },
                }).catch(showError("La durée n'a pas été enregistrée."));
              }}
            />
          </li>
        ))}
      </List>
      <Hint>La durée baisse à la fin de chacun de ses tours.</Hint>
    </Container>
  );
};

const Container = styled.div`
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const List = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: flex;
    align-items: center;
    gap: 9px;
  }

  > li > span:nth-of-type(2) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  output {
    min-width: 74px;
  }
`;

const Dot = styled.span`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
`;

const Hint = styled.p`
  margin: 8px 0 0;
  color: ${ds.colors.textMuted};
  font-size: 12px;
`;
