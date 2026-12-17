import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { Accordion, Col, Headline, KeyValue, Layout, NoValue, Row } from '@folio/stripes/components';
import { useStripes } from '@folio/stripes/core';
import { useTiers } from '@projectreshare/stripes-reshare';

import formatCosts from '#/util/formatCosts';
import { findAgreedCost } from '#/util/formatCondition';
import { findMatchingTier } from '#/util/tiers';
import { useNotificationList } from '../../chat/useNotifications';
import DueDate from '../../DueDate';

const RequestInfo = ({ request }) => {
  const intl = useIntl();
  const illRequest = request?.illRequest || {};
  const serviceInfo = illRequest?.serviceInfo || {};
  const bibliographicInfo = illRequest?.bibliographicInfo || {};

  const colKeyVal = (labelId, value, xs = 3) => {
    return (
      <Col xs={xs}>
        <KeyValue
          label={<FormattedMessage id={labelId} />}
          value={value}
        />
      </Col>
    );
  };

  const { serviceType } = serviceInfo;
  const serviceLevel = serviceInfo.serviceLevel?.['#text'];
  const stripes = useStripes();
  const showCost = stripes.config?.reshare?.showCost;

  // Cost is what the requester offered: its maximum, or zero when it sent none,
  // which the broker reads as reciprocal. A cost the supplier quoted on a
  // condition and the requester accepted is shown beside it.
  const cost = formatCosts(illRequest.billingInfo?.maximumCosts)
    ?? formatCosts({ monetaryValue: '0.00', currencyCode: { '#text': stripes.currency } });

  // Shares its query key with the chat badge ViewRoute already fetches.
  const { data: notifications } = useNotificationList(request?.id);
  const agreedCondition = findAgreedCost(notifications?.items, request?.supplierSymbol);
  // To the cent, as the maximum is sent.
  const agreedCost = agreedCondition && formatCosts({
    monetaryValue: Number(agreedCondition.cost).toFixed(2),
    currencyCode: { '#text': agreedCondition.currency },
  });

  // Without a matching tier the level is shown instead.
  const { tiers, isSettled: tiersSettled } = useTiers();
  const tier = findMatchingTier(illRequest, tiers);

  const onLoan = ['Loaned', 'Overdue', 'Recalled'].includes(request?.illResponse?.statusInfo?.status);

  const location = useLocation();
  const [showStateCode, setShowStateCode] = useState(false);

  return (
    <Accordion
      id="requestInfo"
      label={<FormattedMessage id="ui-rs.flow.sections.requestInfo" />}
    >
      <Layout className="padding-top-gutter" onClick={e => (e.altKey || e.ctrlKey || e.shiftKey) && setShowStateCode(true)}>
        <Headline margin="none" size="large">
          <FormattedMessage id={`stripes-reshare.states.${request.state}`} defaultMessage={request.state} />
          {showStateCode && <span> ({request.state})</span>}
        </Headline>
        {`${intl.formatMessage({ id: 'ui-rs.flow.info.updated' }, { date: intl.formatDate(request.updatedAt) })} `}
        <Link to={{
          pathname: location?.pathname?.replace('flow', 'details'),
          search: location?.search,
          state: {
            scrollToEventHistory: true
          }
        }}
        >
          <FormattedMessage id="ui-rs.flow.info.viewAuditLog" />
        </Link>
      </Layout>
      <Layout className="padding-top-gutter">
        <Row>
          {colKeyVal('ui-rs.flow.info.requester', request.requesterSymbol || <NoValue />)}
          {colKeyVal('ui-rs.flow.info.supplier', request.supplierSymbol || <NoValue />)}
          {colKeyVal('ui-rs.flow.info.volumesNeeded', bibliographicInfo.volume || <NoValue />)}
          {colKeyVal(
            'ui-rs.information.serviceType',
            serviceType
              ? <FormattedMessage id={`stripes-reshare.iso18626.ServiceType.${serviceType}`} defaultMessage={serviceType} />
              : <NoValue />
          )}
        </Row>
        {tiersSettled &&
          <Row>
            {tier
              ? colKeyVal('ui-rs.information.tier', tier.name, 6)
              : serviceLevel !== undefined && colKeyVal(
                'ui-rs.information.serviceLevel',
                <FormattedMessage id={`stripes-reshare.iso18626.ServiceLevel.${serviceLevel}`} defaultMessage={serviceLevel} />
              )}
            {showCost && colKeyVal('ui-rs.information.cost', cost)}
            {showCost && agreedCost && colKeyVal('ui-rs.information.agreedCost', agreedCost)}
          </Row>
        }
        <Row>
          {colKeyVal(
            'ui-rs.flow.info.dueDate',
            (request.dueDate && <DueDate value={request.dueDate} />)
              || (onLoan && <FormattedMessage id="ui-rs.flow.info.dueDate.openEnded" />)
              || <NoValue />
          )}
        </Row>
        <Row>
          {serviceInfo.note &&
            <Col xs={6}>
              <KeyValue
                label={<FormattedMessage id="ui-rs.information.notes" />}
                value={serviceInfo.note}
              />
            </Col>
          }
          {request.internalNote &&
            <Col xs={6}>
              <KeyValue
                label={<FormattedMessage id="ui-rs.information.internalNote" />}
                value={request.internalNote}
              />
            </Col>
          }
        </Row>
      </Layout>
    </Accordion>
  );
};

export default RequestInfo;
